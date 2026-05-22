const fs = require('fs');
const path = require('path');

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // 1. Fix broken onChange
  // Pattern: onChange={(val) = style={{height: 44}}> setSelectedQuizId(val)}
  // Or: onChange={(val) = style={{height: 44}}> setFilterStatus(val as Appeal['status'] | 'all')}
  // We can just match: onChange={(val) = style={{([^}]+)}}>
  content = content.replace(/onChange=\{\(val\)\s*=\s*style=\{\{([^}]+)\}\}>\s*/g, 'style={{$1}} onChange={(val) => ');

  // 2. Fix broken grid style
  // Pattern: style={{minmax(0, 1fr))', minmax(0, 1fr))', gridTemplateColumns: 'repeat(3}}
  // We want to replace ANY style tag that contains minmax(0, 1fr))', with a clean grid style
  content = content.replace(/style=\{\{[^}]*minmax\(0,\s*1fr\)\)',[^}]*\}\}/g, "style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}");
  content = content.replace(/style=\{\{[^}]*gridTemplateColumns:\s*'repeat\([123]\}\}/g, "style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}");

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`ULTIMATE FIX applied to ${filePath}`);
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
