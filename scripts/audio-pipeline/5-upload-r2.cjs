#!/usr/bin/env node
/**
 * 5-upload-r2.cjs
 * Upload cut audio clips in <work_dir>/clips/ to Cloudflare R2 (embroid-001).
 *
 * Usage:
 *   node scripts/audio-pipeline/5-upload-r2.cjs <work_dir>
 */

const fs = require('fs');
const path = require('path');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

const workDir = process.argv[2];
if (!workDir) {
  console.error('Usage: node scripts/audio-pipeline/5-upload-r2.cjs <work_dir>');
  process.exit(1);
}

const s3Client = new S3Client({
  region: 'auto',
  endpoint: 'https://11927bf8264141e4f5b12471ea4d95d8.r2.cloudflarestorage.com',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});
const BUCKET_NAME = 'embroid-001';

async function main() {
  const items = JSON.parse(fs.readFileSync(path.join(workDir, 'timestamps.json'), 'utf8'));
  const clipsDir = path.join(workDir, 'clips');

  for (const item of items) {
    const filePath = path.join(clipsDir, `${item.hash}.mp3`);
    if (!fs.existsSync(filePath)) {
      console.warn(`Skipping missing clip: ${filePath}`);
      continue;
    }
    const body = fs.readFileSync(filePath);
    await s3Client.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: item.r2_key,
      Body: body,
      ContentType: 'audio/mpeg',
    }));
    console.log(`Uploaded ${item.id} -> s3://${BUCKET_NAME}/${item.r2_key}`);
  }
  console.log('All clips uploaded to R2.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
