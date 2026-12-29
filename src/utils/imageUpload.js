import multer from 'multer';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { config } from '../config/env.js';
import { deleteFile, getPublicUrl, s3Client } from '../config/storage.js';

/** Shared image upload settings for products, categories and banners */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error('Only image files are allowed'), { statusCode: 400, isOperational: true }));
    }
  },
});

/** Save an image and return its public URL */
export const uploadImage = async (file, folder) => {
  // Characters such as # ? % would break the image link
  const safeName = file.originalname.replace(/[^\w.-]+/g, '-').slice(-100);
  const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
    })
  );
  return getPublicUrl(key);
};

/**
 * Delete a stored image by its URL. Ignores images that are not in our storage.
 * Never throws: a file left behind must not block the vendor's change.
 */
export const removeImage = async (imageUrl) => {
  const prefix = getPublicUrl('x').slice(0, -1);
  if (!imageUrl || !imageUrl.startsWith(prefix)) return;
  try {
    await deleteFile(imageUrl.slice(prefix.length));
  } catch (error) {
    console.error('Old image was not deleted:', error.message);
  }
};
