import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from './env.js';
import { generateId } from '../utils/helpers.js';

// Initialize S3 client for Neon Object Storage
export const s3Client = new S3Client({
  region: config.storage.region,
  endpoint: config.storage.endpoint,
  credentials: {
    accessKeyId: config.storage.accessKeyId,
    secretAccessKey: config.storage.secretAccessKey,
  },
  forcePathStyle: config.storage.forcePathStyle,
});

/**
 * Storage folders
 */
export const STORAGE_FOLDERS = {
  PRODUCTS: 'products/',
  CATEGORIES: 'categories/',
  BANNERS: 'banners/',
  BRANDING: 'branding/',
};

/**
 * Upload file to storage
 * @param {Buffer} fileBuffer - File buffer
 * @param {string} folder - Folder path (use STORAGE_FOLDERS)
 * @param {string} mimeType - File MIME type
 * @returns {Promise<string>} - Object key (path in bucket)
 */
export const uploadFile = async (fileBuffer, folder, mimeType) => {
  try {
    // Generate unique filename
    const extension = mimeType.split('/')[1];
    const filename = `${generateId('img')}.${extension}`;
    const key = `${folder}${filename}`;

    const command = new PutObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
      Body: fileBuffer,
      ContentType: mimeType,
    });

    await s3Client.send(command);

    return key;
  } catch (error) {
    console.error('Storage upload error:', error);
    throw new Error('Failed to upload file');
  }
};

/**
 * Delete file from storage
 * @param {string} key - Object key
 * @returns {Promise<void>}
 */
export const deleteFile = async (key) => {
  try {
    const command = new DeleteObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
    });

    await s3Client.send(command);
  } catch (error) {
    console.error('Storage delete error:', error);
    throw new Error('Failed to delete file');
  }
};

/**
 * Generate public URL for file
 * @param {string} key - Object key
 * @returns {string} - Public URL
 */
export const getPublicUrl = (key) => {
  if (!key) return null;
  // Path-style URL for public_read bucket
  return `${config.storage.endpoint}/${config.storage.bucket}/${key}`;
};

/**
 * Generate presigned URL (for private files, if needed in future)
 * @param {string} key - Object key
 * @param {number} expiresIn - Expiration in seconds (default: 1 hour)
 * @returns {Promise<string>} - Signed URL
 */
export const getPresignedUrl = async (key, expiresIn = 3600) => {
  try {
    const command = new GetObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
    });

    const url = await getSignedUrl(s3Client, command, { expiresIn });
    return url;
  } catch (error) {
    console.error('Presigned URL error:', error);
    throw new Error('Failed to generate presigned URL');
  }
};

/**
 * Validate file type
 * @param {string} mimeType - File MIME type
 * @returns {boolean}
 */
export const isValidImageType = (mimeType) => {
  return config.upload.allowedImageTypes.includes(mimeType);
};

/**
 * Validate file size
 * @param {number} sizeInBytes - File size in bytes
 * @returns {boolean}
 */
export const isValidFileSize = (sizeInBytes) => {
  const maxSizeInBytes = config.upload.maxFileSizeMB * 1024 * 1024;
  return sizeInBytes <= maxSizeInBytes;
};
