const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(process.cwd(), 'public');
http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') url = '/index.html';
  const file = path.join(root, url);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    const type = url.endsWith('.svg') ? 'image/svg+xml'
      : url.endsWith('.html') ? 'text/html'
      : url.endsWith('.js') ? 'text/javascript'
      : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type });
    res.end(data);
  });
}).listen(8123, () => console.log('up'));
