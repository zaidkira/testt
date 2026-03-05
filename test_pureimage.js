const PImage = require('pureimage');
const fs = require('fs');
const arabicReshaper = require('arabic-reshaper');
const bidiFactory = require('bidi-js');
const bidi = bidiFactory();

const font = PImage.registerFont('C:\\Windows\\Fonts\\arial.ttf', 'Arial');

font.load(() => {
    const img = PImage.make(400, 100);
    const ctx = img.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.font = "30pt Arial";

    const text = "مرحبا بالعالم";
    const reshaped = arabicReshaper.convertArabic(text);
    const visual = bidi.getReorderedString(reshaped);

    // In Canvas, we usually draw RTL by aligning right
    ctx.textAlign = 'right';
    ctx.fillText(visual, 380, 50);

    PImage.encodePNGToStream(img, fs.createWriteStream('test_arabic_img.png')).then(() => {
        console.log("Image created: test_arabic_img.png");
    });
});
