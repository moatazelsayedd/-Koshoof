const fs = require('fs');
const path = require('path');

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // Fix 1: onChange={(val) = style={{height: 44}}>
  // There could be other heights, e.g. height: 40. We capture the styles.
  content = content.replace(/onChange=\{\(val\)\s*=\s*style=\{\{([^}]+)\}\}>\s*/g, 'style={{$1}} onChange={(val) => ');

  // Fix 2: gridTemplateColumns broken strings
  // style={{minmax(0, 1fr))', minmax(0, 1fr))', gridTemplateColumns: 'repeat(3}}
  // style={{minmax(0, 1fr))', gridTemplateColumns: 'repeat(2}}
  content = content.replace(/style=\{\{minmax\(0,\s*1fr\)\)',\s*minmax\(0,\s*1fr\)\)',\s*gridTemplateColumns:\s*'repeat\(3\}\}/g, "style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}");
  content = content.replace(/style=\{\{minmax\(0,\s*1fr\)\)',\s*gridTemplateColumns:\s*'repeat\(2\}\}/g, "style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}");
  content = content.replace(/style=\{\{minmax\(0,\s*1fr\)\)',\s*gridTemplateColumns:\s*'repeat\(1\}\}/g, "style={{ display: 'grid', gridTemplateColumns: 'repeat(1, minmax(0, 1fr))' }}");

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Patched ${filePath}`);
  }
}

function walk(dir) {
  fs.readdirSync(dir).forEach(file => {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      walk(fullPath);
    } else if (fullPath.endsWith('.tsx') || fullPath.endsWith('.ts') || fullPath.endsWith('.jsx')) {
      processFile(fullPath);
    }
  });
}

walk(path.join(__dirname, 'src'));
