const s = require('fs').readFileSync('public/index.html', 'utf8');
const k = s.indexOf('id="ad-slot"');
console.log('ad-slot at', k);
console.log('context:', JSON.stringify(s.slice(k - 120, k + 60)));
const tail = s.lastIndexOf('</body>');
console.log('tail:', JSON.stringify(s.slice(tail - 260, tail + 10)));
const blocks = [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)];
console.log('blocks', blocks.length, blocks.map((b) => b[1].length));
