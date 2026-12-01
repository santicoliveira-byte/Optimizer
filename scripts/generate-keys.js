#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const count = parseInt(process.argv[2], 10) || 50;
const privKeyPath = path.resolve(__dirname, 'ed25519-private.pem');

if (!fs.existsSync(privKeyPath)) {
  console.error('❌ Chave privada Ed25519 não encontrada em:', privKeyPath);
  process.exit(1);
}

const privateKeyPem = fs.readFileSync(privKeyPath, 'utf8');
const keys = [];

for (let i = 1; i <= count; i++) {
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const tag = `BUY${String(i).padStart(3, '0')}${rand}`;
  const payload = `OPT-PRO2-${tag}`;
  const sig = crypto.sign(null, Buffer.from(payload, 'utf8'), privateKeyPem).toString('base64url');
  keys.push(`${payload}-${sig}`);
}

const outputPath = path.resolve(__dirname, '../license-keys-for-sale.txt');
fs.writeFileSync(outputPath, keys.join('\n') + '\n', 'utf8');

console.log(`\n✅ ${count} Chaves PRO Ed25519 (v2 assimétricas) geradas com sucesso!`);
console.log(`Ficheiro guardado em: ${outputPath}`);
console.log('\nExemplo das primeiras 5 chaves:');
keys.slice(0, 5).forEach((k, idx) => console.log(`  ${idx + 1}. ${k}`));
