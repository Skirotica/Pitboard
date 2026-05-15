'use strict'
// Generates simple PNG icons using pure Node.js canvas-free approach
// Creates SVG files that browsers accept as PWA icons
const fs = require('fs')
const path = require('path')

const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${size * 0.2}" fill="#f59e0b"/>
  <text x="50%" y="56%" font-size="${size * 0.5}" font-family="system-ui,sans-serif" font-weight="700"
        text-anchor="middle" dominant-baseline="middle" fill="#1c1917">P</text>
</svg>`

fs.writeFileSync(path.join(__dirname, 'public', 'icon-192.svg'), svg(192))
fs.writeFileSync(path.join(__dirname, 'public', 'icon-512.svg'), svg(512))

// Also write minimal PNG headers as placeholders (browsers use SVG fine for PWA)
// Real PNGs can replace these later
console.log('SVG icons written to public/icon-192.svg and public/icon-512.svg')
console.log('Update manifest.json to reference .svg if PNG generation is skipped.')
