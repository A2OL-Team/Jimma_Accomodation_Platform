export interface FileSignatureResult {
  isValid: boolean;
  detectedExtension: string;
  detectedMime: string;
  error?: string;
}

export interface ValidationOptions {
  allowedMimes?: string[];
  allowPdf?: boolean;
}

/**
 * Validates file buffer by inspecting magic bytes (binary signatures).
 * Detects real file format, rejects executable binaries and script payloads,
 * and verifies that the reported MIME type matches the detected content signature.
 */
export function validateFileContent(
  file: Express.Multer.File,
  options: ValidationOptions = {}
): FileSignatureResult {
  const buffer = file.buffer;
  const allowedMimes = options.allowedMimes || ['image/jpeg', 'image/png', 'image/webp'];
  if (options.allowPdf && !allowedMimes.includes('application/pdf')) {
    allowedMimes.push('application/pdf');
  }

  if (!buffer || buffer.length < 8) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: '',
      error: 'File is empty or too small to be a valid image',
    };
  }

  // 1. Explicitly check for known executable / dangerous signatures
  // Windows PE executable / DLL (MZ: 4D 5A)
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: 'application/x-dosexec',
      error: 'Executable files are strictly forbidden',
    };
  }

  // Linux ELF binary (\x7FELF: 7F 45 4C 46)
  if (
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46
  ) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: 'application/x-executable',
      error: 'Executable binary files are strictly forbidden',
    };
  }

  // Shell script (#!)
  if (buffer[0] === 0x23 && buffer[1] === 0x21) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: 'text/x-shellscript',
      error: 'Script files are strictly forbidden',
    };
  }

  // Text / HTML / PHP / XML detection in first 64 bytes
  const headerSlice = buffer.subarray(0, Math.min(64, buffer.length)).toString('utf8').toLowerCase();
  if (
    headerSlice.includes('<?php') ||
    headerSlice.includes('<script') ||
    headerSlice.includes('<html') ||
    headerSlice.includes('<!doctype')
  ) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: 'text/html',
      error: 'Script or HTML files are strictly forbidden',
    };
  }

  // 2. Detect legitimate image & document signatures
  let detectedExtension = '';
  let detectedMime = '';

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detectedExtension = '.jpg';
    detectedMime = 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detectedExtension = '.png';
    detectedMime = 'image/png';
  }
  // PDF: %PDF- (25 50 44 46 2D)
  else if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    detectedExtension = '.pdf';
    detectedMime = 'application/pdf';
  }
  // WEBP: RIFF....WEBP (52 49 46 46 .... 57 45 42 50)
  else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedExtension = '.webp';
    detectedMime = 'image/webp';
  }

  // 3. Reject if format could not be identified from magic bytes
  if (!detectedMime) {
    return {
      isValid: false,
      detectedExtension: '',
      detectedMime: '',
      error: 'Invalid or unrecognized file format. Only JPEG, PNG, and WebP are allowed.',
    };
  }

  // 4. Verify detected format is within allowed MIME list
  if (!allowedMimes.includes(detectedMime)) {
    return {
      isValid: false,
      detectedExtension,
      detectedMime,
      error: `File type '${detectedMime}' is not permitted. Allowed types: ${allowedMimes.join(', ')}`,
    };
  }

  // 5. Verify reported MIME matches detected MIME (prevent MIME spoofing)
  if (file.mimetype && file.mimetype.toLowerCase() !== detectedMime.toLowerCase()) {
    // Treat image/jpg and image/jpeg as equivalent
    const isJpegEquiv =
      (file.mimetype.toLowerCase() === 'image/jpg' && detectedMime === 'image/jpeg') ||
      (file.mimetype.toLowerCase() === 'image/jpeg' && detectedMime === 'image/jpeg');

    if (!isJpegEquiv) {
      return {
        isValid: false,
        detectedExtension,
        detectedMime,
        error: `MIME type mismatch: client reported '${file.mimetype}' but file signature indicates '${detectedMime}'`,
      };
    }
  }

  return {
    isValid: true,
    detectedExtension,
    detectedMime,
  };
}
