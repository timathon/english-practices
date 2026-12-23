const fs = require('fs');
const path = require('path');
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");

const s3Client = new S3Client({
    region: "auto",
    endpoint: "https://11927bf8264141e4f5b12471ea4d95d8.r2.cloudflarestorage.com",
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

const BUCKET_NAME = "embroid-001";
const R2_PREFIX = "ep/songs";

async function uploadFile(filePath) {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
        console.error(`❌ Error: File not found: ${resolved}`);
        process.exit(1);
    }

    const fileName = path.basename(resolved);
    const r2Key = `${R2_PREFIX}/${fileName}`;
    const ext = path.extname(fileName).toLowerCase();
    const contentType = ext === '.mp4' ? 'video/mp4' : 'audio/mpeg';

    console.log(`Uploading ${fileName} -> ${BUCKET_NAME}/${r2Key}...`);

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            await s3Client.send(new PutObjectCommand({
                Bucket: BUCKET_NAME,
                Key: r2Key,
                Body: fs.readFileSync(resolved),
                ContentType: contentType,
            }));
            console.log(`  ✅ Uploaded ${r2Key}`);
            return;
        } catch (e) {
            console.warn(`  Attempt ${attempt} failed: ${e.message}`);
            if (attempt < 3) {
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }
    }

    console.error(`❌ Failed to upload ${fileName} after 3 attempts.`);
    process.exit(1);
}

async function main() {
    if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
        console.error("❌ Error: AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set in the environment.");
        process.exit(1);
    }

    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error("Usage: node scripts/upload_vocab_songs.cjs <file1.mp3> [file2.mp3 ...]");
        process.exit(1);
    }

    for (const filePath of args) {
        await uploadFile(filePath);
    }

    console.log("\n🎉 All vocab song files have been successfully uploaded to R2!");
}

main().catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
});
