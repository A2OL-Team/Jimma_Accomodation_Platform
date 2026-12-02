
#requires -Version 5.1

<#
    Reset-SuperAdminPassword.ps1

    Resets the password of the existing SUPER_ADMIN account:
    admin@example.com

    Target database:
    jimma_accommodation_db

    Requirements:
    - Run from the backend directory.
    - Backend .env must contain the correct DATABASE_URL.
    - Node.js, Prisma and bcryptjs must be installed.
    - Backend login API must be running on port 5000.
#>

$ErrorActionPreference = 'Stop'

# ------------------------------------------------------------
# 0. Initialize variables
# ------------------------------------------------------------

$securePwd = $null
$ptr = [IntPtr]::Zero
$plainPwd = $null
$proc = $null
$tempJsPath = $null
$dbUpdateSucceeded = $false

$loginUri = 'http://localhost:5000/api/auth/login'
$adminEmail = 'admin@example.com'

# ------------------------------------------------------------
# 1. Main execution
# ------------------------------------------------------------

try {

    # --------------------------------------------------------
    # 1.1 Verify required files
    # --------------------------------------------------------

    if (-not (Test-Path (Join-Path $PSScriptRoot '.env'))) {
        throw 'Backend .env file was not found.'
    }

    if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules\@prisma\client'))) {
        throw 'Prisma Client is not installed in the backend directory.'
    }

    if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules\bcryptjs'))) {
        throw 'bcryptjs is not installed in the backend directory.'
    }

    # --------------------------------------------------------
    # 1.2 Request password securely
    # --------------------------------------------------------

    $securePwd = Read-Host 'Enter new password for admin@example.com' -AsSecureString

    if ($securePwd.Length -eq 0) {
        throw 'Password cannot be empty.'
    }

    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePwd)
    $plainPwd = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)

    if ([string]::IsNullOrEmpty($plainPwd)) {
        throw 'Password cannot be empty.'
    }

    # --------------------------------------------------------
    # 1.3 Create temporary Node.js helper
    # --------------------------------------------------------

    $guid = [guid]::NewGuid().ToString('N')
    $tempJsPath = Join-Path $PSScriptRoot "tmp_reset_$guid.js"

    $nodeScript = @"
require('dotenv').config({
    path: require('path').resolve(__dirname, '.env')
});

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

let prisma = null;

(async () => {
    try {
        // Verify exact database target
        if (!process.env.DATABASE_URL) {
            throw new Error('DATABASE_URL is missing');
        }

        const dbUrl = new URL(process.env.DATABASE_URL);
        const dbName = dbUrl.pathname.split('/').pop();

        if (dbName !== 'jimma_accommodation_db') {
            throw new Error('Database target mismatch');
        }

        // Read password from STDIN
        let password = '';

        process.stdin.setEncoding('utf8');

        for await (const chunk of process.stdin) {
            password += chunk;
        }

        // Remove only the newline added by PowerShell WriteLine
        password = password.replace(/\r?\n$/, '');

        if (!password) {
            throw new Error('Empty password received');
        }

        prisma = new PrismaClient();

        // Find existing administrator
        const email = 'admin@example.com';

        const user = await prisma.user.findUnique({
            where: { email }
        });

        if (!user) {
            throw new Error('ADMIN_NOT_FOUND');
        }

        if (user.role !== 'SUPER_ADMIN') {
            throw new Error('ROLE_MISMATCH');
        }

        // Match existing authentication configuration
        const passwordHash = await bcrypt.hash(password, 10);

        // Update only the password hash
        await prisma.user.update({
            where: { email },
            data: { passwordHash }
        });

        console.log('DB_UPDATE_SUCCEEDED');

    } catch (error) {
    // Sanitize error output: provide generic categories without exposing secrets
    if (error?.message?.includes('DATABASE_URL')) {
        console.error('DATABASE_CONNECTION_FAILURE');
    } else if (error?.message?.includes('ADMIN_NOT_FOUND')) {
        console.error('ADMIN_NOT_FOUND');
    } else if (error?.message?.includes('ROLE_MISMATCH')) {
        console.error('ROLE_MISMATCH');
    } else {
        console.error('PASSWORD_UPDATE_FAILURE');
    }
    process.exitCode = 1;
    } finally {
        if (prisma) {
            try {
                await prisma.`$disconnect();
            } catch (error) {
                console.error('PRISMA_DISCONNECT_FAILURE');
                process.exitCode = 1;
            }
        }
    }
})();
"@

    # IMPORTANT:
    # The here-string closing marker must be alone on its line.
    Set-Content -Path $tempJsPath -Value $nodeScript -Encoding UTF8 -NoNewline

    # --------------------------------------------------------
    # 1.4 Verify login API connectivity
    # --------------------------------------------------------

    try {
        $null = Invoke-WebRequest `
            -Uri $loginUri `
            -Method Get `
            -UseBasicParsing `
            -TimeoutSec 5
    }
    catch {
        if ($null -eq $_.Exception.Response) {
            throw 'Login API is unreachable. Start the backend first.'
        }
    }

    # --------------------------------------------------------
    # 1.5 Start Node.js helper
    # --------------------------------------------------------

    $psi = New-Object System.Diagnostics.ProcessStartInfo

    $psi.FileName = 'node'
    $psi.Arguments = '"' + $tempJsPath + '"'
    $psi.WorkingDirectory = $PSScriptRoot
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi

    if (-not $proc.Start()) {
        throw 'Unable to start Node.js.'
    }

    # Read output asynchronously to prevent pipe deadlocks
    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()

    # Transfer password through STDIN, not command-line arguments
    $proc.StandardInput.WriteLine($plainPwd)
    $proc.StandardInput.Close()

    $proc.WaitForExit()

    $nodeStderr = $stderrTask.Result

Write-Host "`n--- Node.js standard output ---" -ForegroundColor Cyan
Write-Host $nodeStdout

Write-Host "`n--- Node.js error output ---" -ForegroundColor Yellow
Write-Host $nodeStderr

Write-Host "`nNode.js exit code: $nodeExitCode" -ForegroundColor Cyan

    # --------------------------------------------------------
    # 1.6 Verify database update result
    # --------------------------------------------------------

    $markerFound = $false

    foreach ($line in ($nodeStdout -split "`r?`n")) {
        if ($line.Trim() -ceq 'DB_UPDATE_SUCCEEDED') {
            $markerFound = $true
            break
        }
    }

    if ($markerFound) {
        $dbUpdateSucceeded = $true
    }

    if (-not $dbUpdateSucceeded) {
        throw 'Database password update was not confirmed. Check backend database configuration and Node.js errors.'
    }

    if ($nodeExitCode -ne 0) {
        throw 'The database update was reported, but Prisma cleanup failed. Login verification was stopped.'
    }

    Write-Host 'Database password update succeeded.' -ForegroundColor Green

    # --------------------------------------------------------
    # 1.7 Verify login using the new password
    # --------------------------------------------------------

    $loginBody = @{
        email = $adminEmail
        password = $plainPwd
    } | ConvertTo-Json

    try {
        $loginResp = Invoke-RestMethod `
            -Uri $loginUri `
            -Method Post `
            -Body $loginBody `
            -ContentType 'application/json'

        if (
            $null -eq $loginResp.user -or
            $loginResp.user.email -ne $adminEmail -or
            $loginResp.user.role -ne 'SUPER_ADMIN'
        ) {
            throw 'Unexpected login response.'
        }

        Write-Host 'Login verification succeeded.' -ForegroundColor Green
        Write-Host 'Account: admin@example.com'
        Write-Host 'Role: SUPER_ADMIN'

    }
    catch {
        throw 'Password update was completed, but login verification failed. Do not assume the new credentials work.'
    }

}
catch {
    Write-Host ''
    Write-Host 'PASSWORD RESET FAILED:' -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
}
finally {

    # --------------------------------------------------------
    # 2. Cleanup
    # --------------------------------------------------------

    if ($proc) {
        try {
            if (-not $proc.HasExited) {
                $proc.Kill()
            }
        } catch {}

        try {
            $proc.Dispose()
        } catch {}
    }

    if ($tempJsPath -and (Test-Path -LiteralPath $tempJsPath)) {
        Remove-Item -LiteralPath $tempJsPath -Force -ErrorAction SilentlyContinue
    }

    if ($ptr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }

    if ($securePwd) {
        $securePwd.Dispose()
    }

    $plainPwd = $null
}

