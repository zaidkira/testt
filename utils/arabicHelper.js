const arabicReshaper = require('arabic-reshaper');

// CP864 Mapping Table (Comprehensive)
// Maps Unicode Presentation Forms-B to CP864 byte values
const unicodeToCP864 = {
    ' ': 0x20,
    '!': 0x21, '"': 0x22, '#': 0x23, '$': 0x24, '%': 0x25, '&': 0x26, '\'': 0x27,
    '(': 0x28, ')': 0x29, '*': 0x2A, '+': 0x2B, ',': 0x2C, '-': 0x2D, '.': 0x2E, '/': 0x2F,
    '0': 0x30, '1': 0x31, '2': 0x32, '3': 0x33, '4': 0x34, '5': 0x35, '6': 0x36, '7': 0x37, '8': 0x38, '9': 0x39,
    ':': 0x3A, ';': 0x3B, '<': 0x3C, '=': 0x3D, '>': 0x3E, '?': 0x3F,
    '@': 0x40,
    // Latin A-Z
    'A': 0x41, 'B': 0x42, 'C': 0x43, 'D': 0x44, 'E': 0x45, 'F': 0x46, 'G': 0x47, 'H': 0x48, 'I': 0x49, 'J': 0x4A, 'K': 0x4B, 'L': 0x4C, 'M': 0x4D, 'N': 0x4E, 'O': 0x4F, 'P': 0x50, 'Q': 0x51, 'R': 0x52, 'S': 0x53, 'T': 0x54, 'U': 0x55, 'V': 0x56, 'W': 0x57, 'X': 0x58, 'Y': 0x59, 'Z': 0x5A,
    '[': 0x5B, '\\': 0x5C, ']': 0x5D, '^': 0x5E, '_': 0x5F,
    // Latin a-z
    'a': 0x61, 'b': 0x62, 'c': 0x63, 'd': 0x64, 'e': 0x65, 'f': 0x66, 'g': 0x67, 'h': 0x68, 'i': 0x69, 'j': 0x6A, 'k': 0x6B, 'l': 0x6C, 'm': 0x6D, 'n': 0x6E, 'o': 0x6F, 'p': 0x70, 'q': 0x71, 'r': 0x72, 's': 0x73, 't': 0x74, 'u': 0x75, 'v': 0x76, 'w': 0x77, 'x': 0x78, 'y': 0x79, 'z': 0x7A,
    '{': 0x7B, '|': 0x7C, '}': 0x7D, '~': 0x7E,

    // Arabic Glyphs (CP864)
    '\uFE80': 0xC1, // Hamza isolated
    '\uFE81': 0x90, // Alef Madda isolated
    '\uFE82': 0x90, // Alef Madda final
    '\uFE83': 0x92, // Alef Hamza Above isolated
    '\uFE84': 0x92, // Alef Hamza Above final
    '\uFE85': 0x93, // Waw Hamza isolated
    '\uFE86': 0x93, // Waw Hamza final
    '\uFE87': 0x94, // Alef Hamza Below isolated
    '\uFE88': 0x94, // Alef Hamza Below final
    '\uFE89': 0x95, // Yeh Hamza isolated
    '\uFE8A': 0x95, // Yeh Hamza final
    '\uFE8B': 0x95, // Yeh Hamza initial
    '\uFE8C': 0x95, // Yeh Hamza medial

    '\u0627': 0xC7, // Alef
    '\uFE8D': 0xC7, // Alef isolated
    '\uFE8E': 0xC8, // Alef final

    '\uFE8F': 0xC9, // Beh isolated
    '\uFE90': 0xCA, // Beh final
    '\uFE91': 0xCB, // Beh initial
    '\uFE92': 0xCC, // Beh medial

    '\uFE93': 0xCD, // Teh Marbuta isolated
    '\uFE94': 0xCE, // Teh Marbuta final

    '\uFE95': 0xCF, // Teh isolated
    '\uFE96': 0xD0, // Teh final
    '\uFE97': 0xD1, // Teh initial
    '\uFE98': 0xD2, // Teh medial

    '\uFE99': 0xD3, // Theh isolated
    '\uFE9A': 0xD3, // Theh final
    '\uFE9B': 0xD4, // Theh initial
    '\uFE9C': 0xD4, // Theh medial

    '\uFE9D': 0xD5, // Jeem isolated
    '\uFE9E': 0xD6, // Jeem final
    '\uFE9F': 0xD7, // Jeem initial
    '\uFEA0': 0xD8, // Jeem medial

    '\uFEA1': 0xD9, // Hah isolated
    '\uFEA2': 0xDA, // Hah final
    '\uFEA3': 0xDB, // Hah initial
    '\uFEA4': 0xDC, // Hah medial

    '\uFEA5': 0xDD, // Khah isolated
    '\uFEA6': 0xDE, // Khah final
    '\uFEA7': 0xDF, // Khah initial
    '\uFEA8': 0xDF, // Khah medial

    '\uFEA9': 0xE0, // Dal isolated
    '\uFEAA': 0xE0, // Dal final

    '\uFEAB': 0xE1, // Thal isolated
    '\uFEAC': 0xE1, // Thal final

    '\uFEAD': 0xE2, // Reh isolated
    '\uFEAE': 0xE2, // Reh final

    '\uFEAF': 0xE3, // Zain isolated
    '\uFEB0': 0xE3, // Zain final

    '\uFEB1': 0xE4, // Seen isolated
    '\uFEB2': 0xE4, // Seen final
    '\uFEB3': 0xE5, // Seen initial
    '\uFEB4': 0xE6, // Seen medial

    '\uFEB5': 0xE7, // Sheen isolated
    '\uFEB6': 0xE7, // Sheen final
    '\uFEB7': 0xE8, // Sheen initial
    '\uFEB8': 0xE9, // Sheen medial

    '\uFEB9': 0xEA, // Sad isolated
    '\uFEBA': 0xEA, // Sad final
    '\uFEBB': 0xEB, // Sad initial
    '\uFEBC': 0xEC, // Sad medial

    '\uFEBD': 0xED, // Dad isolated
    '\uFEBE': 0xED, // Dad final
    '\uFEBF': 0xEE, // Dad initial
    '\uFEC0': 0xEF, // Dad medial

    '\uFEC1': 0xF0, // Tah isolated
    '\uFEC2': 0xF0, // Tah final
    '\uFEC3': 0xF0, // Tah initial
    '\uFEC4': 0xF0, // Tah medial

    '\uFEC5': 0xF1, // Zah isolated
    '\uFEC6': 0xF1, // Zah final
    '\uFEC7': 0xF1, // Zah initial
    '\uFEC8': 0xF1, // Zah medial

    '\uFEC9': 0xF2, // Ain isolated
    '\uFECA': 0xF3, // Ain final
    '\uFECB': 0xF4, // Ain initial
    '\uFECC': 0xF5, // Ain medial

    '\uFECD': 0xF6, // Ghain isolated
    '\uFECE': 0xF7, // Ghain final
    '\uFECF': 0xF8, // Ghain initial
    '\uFED0': 0xF9, // Ghain medial

    '\uFED1': 0xFA, // Feh isolated
    '\uFED2': 0xFB, // Feh final
    '\uFED3': 0xFC, // Feh initial
    '\uFED4': 0xFD, // Feh medial

    '\uFED5': 0xFE, // Qaf isolated
    '\uFED6': 0x9B, // Qaf final
    '\uFED7': 0x9C, // Qaf initial
    '\uFED8': 0x9D, // Qaf medial

    '\uFED9': 0x81, // Kaf isolated
    '\uFEDA': 0x82, // Kaf final
    '\uFEDB': 0x83, // Kaf initial
    '\uFEDC': 0x84, // Kaf medial

    '\uFEDD': 0x85, // Lam isolated
    '\uFEDE': 0x86, // Lam final
    '\uFEDF': 0x87, // Lam initial
    '\uFEE0': 0x88, // Lam medial

    '\uFEE1': 0x89, // Meem isolated
    '\uFEE2': 0x8A, // Meem final
    '\uFEE3': 0x8B, // Meem initial
    '\uFEE4': 0x8C, // Meem medial

    '\uFEE5': 0x8D, // Noon isolated
    '\uFEE6': 0x8E, // Noon final
    '\uFEE7': 0xA1, // Noon initial
    '\uFEE8': 0xA2, // Noon medial

    '\uFEE9': 0xA3, // Heh isolated
    '\uFEEA': 0xA4, // Heh final
    '\uFEEB': 0xA5, // Heh initial
    '\uFEEC': 0xA6, // Heh medial

    '\uFEED': 0xA7, // Waw isolated
    '\uFEEE': 0xA8, // Waw final

    '\uFEEF': 0xA9, // Alef Maksura isolated
    '\uFEF0': 0xA9, // Alef Maksura final

    '\uFEF1': 0xAA, // Yeh isolated
    '\uFEF2': 0xAB, // Yeh final
    '\uFEF3': 0x9E, // Yeh initial
    '\uFEF4': 0x9F, // Yeh medial

    '\uFEFB': 0xAC, // Lam Alef isolated
    '\uFEFC': 0xAD, // Lam Alef final

    '\u060C': 0xAC, // Comma
    '\u061B': 0xBB, // Semicolon
    '\u061F': 0xBF, // Question mark
};

function encodeArabic(text) {
    if (!text) return Buffer.alloc(0);

    // 1. Detect Arabic
    const hasArabic = /[\u0600-\u06FF]/.test(text);

    if (!hasArabic) {
        // Return as-is (Latin text) pass-through
        // Maps standard ASCII 1:1
        const buffer = Buffer.alloc(text.length);
        for (let i = 0; i < text.length; i++) {
            let code = text.charCodeAt(i);
            // Safety check for 8-bit
            buffer[i] = (code < 128) ? code : 0x3F; // fallback to '?'
        }
        return buffer;
    }

    try {
        // 2. Reshape Arabic
        let reshaped = arabicReshaper.convertArabic(text);

        // 3. Reverse (for LTR printers)
        let visual = reshaped.split('').reverse().join('');

        // 4. Map to CP864
        let bytes = [];
        for (let i = 0; i < visual.length; i++) {
            const char = visual[i];
            let code = unicodeToCP864[char];

            if (code !== undefined) {
                bytes.push(code);
            } else {
                const charCode = char.charCodeAt(0);
                bytes.push((charCode < 128) ? charCode : 0x3F);
            }
        }
        return Buffer.from(bytes);

    } catch (err) {
        console.error("Error encoding Arabic:", err);
        return Buffer.from(text, 'ascii'); // Fallback
    }
}

module.exports = { encodeArabic };
