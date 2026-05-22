import { MEDIA_BASE_URL } from '../api/client';

/**
 * Resolves a photo_url from the backend into a full URL that can be used in an <img> tag.
 * 
 * Logic:
 * 1. If path is null/undefined, returns an empty string or placeholder.
 * 2. If path is already an absolute URL (starts with http), returns as-is.
 * 3. Otherwise, prefixes the path with the backend's MEDIA_BASE_URL.
 */
export const resolveImageUrl = (path: string | null | undefined): string => {
  if (!path) return '';
  
  let processedPath = path;

  // Fix legacy "localhost" or "127.0.0.1" URLs saved in DB from previous sessions
  if (processedPath.includes('localhost') || processedPath.includes('127.0.0.1')) {
      // Find where /uploads starts
      const uploadIndex = processedPath.indexOf('/uploads/');
      if (uploadIndex !== -1) {
          processedPath = processedPath.slice(uploadIndex);
      }
  }

  if (processedPath.startsWith('http') || processedPath.startsWith('data:')) {
    return processedPath;
  }
  
  // Ensure we don't end up with double slashes if path starts with /
  const cleanPath = processedPath.startsWith('/') ? processedPath : `/${processedPath}`;
  
  // If MEDIA_BASE_URL is just '/', it means we're in a local proxied dev environment
  // and we should return the relative path as-is.
  if (MEDIA_BASE_URL === '' || MEDIA_BASE_URL === '/') {
      return cleanPath;
  }

  const finalUrl = `${MEDIA_BASE_URL}${cleanPath}`;
  return finalUrl;
};
