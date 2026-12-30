/**
 * Утилита для очистки некорректных данных favorites
 */

/**
 * Проверяет, является ли ID валидным (не HTTP код ошибки)
 */
export const isValidFavoriteId = (id: string | number): boolean => {
  // If it's a non-numeric string (like 'travel-123'), it's valid
  if (typeof id === 'string' && !/^\d+$/.test(id)) {
    return true;
  }
  
  const numericId = typeof id === 'string' ? parseInt(id, 10) : id;
  // If parsing failed (NaN), it's valid
  if (typeof numericId === 'number' && isNaN(numericId)) {
    return true;
  }
  
  // Only treat as invalid if it's a commonly used HTTP error code
  const commonErrorCodes = [400, 401, 403, 404, 500, 503];
  return !(typeof numericId === 'number' && commonErrorCodes.includes(numericId));
};
