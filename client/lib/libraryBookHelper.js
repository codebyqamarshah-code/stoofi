/**
 * Safely unwraps string values from native inputs, plain strings, or
 * SearchableSelect synthetic events ({ target: { name, value }, value }).
 */
export function extractSelectFieldValue(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'object') {
    if (raw.target && raw.target.value !== undefined) {
      return String(raw.target.value ?? '').trim();
    }
    if (raw.value !== undefined) {
      return String(raw.value ?? '').trim();
    }
    return '';
  }
  return String(raw).trim();
}

/**
 * Normalizes create/update payloads for the Library Book model so that
 * malformed UI select event objects or empty strings never trigger Mongoose CastErrors.
 */
export function normalizeBookPayload(body = {}, options = {}) {
  const { partial = false } = options;
  const payload = {};

  const stringFields = [
    'title',
    'categoryId',
    'category',
    'subject',
    'className',
    'bookNo',
    'isbnNo',
    'publisher',
    'author',
    'rackNo',
    'description'
  ];

  for (const field of stringFields) {
    if (body[field] !== undefined || !partial) {
      if (body[field] !== undefined) {
        payload[field] = extractSelectFieldValue(body[field]);
      } else if (!partial) {
        payload[field] = '';
      }
    }
  }

  if (body.quantity !== undefined || !partial) {
    const rawQty = body.quantity;
    if (rawQty === '' || rawQty === null || rawQty === undefined) {
      if (!partial) payload.quantity = 1;
    } else {
      const parsedQty = Number(rawQty);
      payload.quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
    }
  }

  if (body.price !== undefined || !partial) {
    const rawPrice = body.price;
    if (rawPrice === '' || rawPrice === null || rawPrice === undefined) {
      if (!partial) payload.price = 0;
    } else {
      const parsedPrice = Number(rawPrice);
      payload.price = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
    }
  }

  return payload;
}
