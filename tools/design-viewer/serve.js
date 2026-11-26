// Opens the Final Design PDF page by page in the browser (pdf.js), to compare the app with the design.
// Usage: node tools/design-viewer/serve.js "C:\path\to\Aseel-Final-Design.pdf"   → http://localhost:3311/#6 (page 6)
// In the browser console, showMany([19, 20, 21]) stacks several pages and returns their text.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PDF = process.argv[2];
if (!PDF || !fs.existsSync(PDF)) {
  console.error('Give the path to the Final Design PDF, e.g. node tools/design-viewer/serve.js "C:\\Users\\me\\Downloads\\Aseel-Final-Design_1.pdf"');
  process.exit(1);
}
const PORT = Number(process.env.VIEWER_PORT) || 3311;

http.createServer((req, res) => {
  if (req.url.startsWith('/final.pdf')) {
    const stat = fs.statSync(PDF);
    const range = req.headers.range;
    if (range) {
      const [s, e] = range.replace('bytes=', '').split('-');
      const start = Number(s);
      const end = e ? Number(e) : stat.size - 1;
      res.writeHead(206, { 'Content-Type': 'application/pdf', 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      return fs.createReadStream(PDF, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(PDF).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  return fs.createReadStream(path.join(__dirname, 'index.html')).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log('Design viewer on http://localhost:' + PORT));
