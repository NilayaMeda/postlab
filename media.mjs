export const uploadFormats = {
  Image: {accept:'image/png,image/jpeg,image/webp,image/gif', label:'Upload image', multiple:false, limit:15},
  Carousel: {accept:'image/png,image/jpeg,image/webp,application/pdf,.pdf', label:'Upload carousel slides', multiple:true, limit:20},
  Video: {accept:'video/mp4,video/webm,video/quicktime,.mov', label:'Upload video', multiple:false, limit:100}
};

function openMedia() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('postlab-media', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('uploads');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function mediaTransaction(mode, operation) {
  const db = await openMedia();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('uploads', mode);
      const request = operation(transaction.objectStore('uploads'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function saveMedia(format, files) {
  const config = uploadFormats[format];
  const validType = file => config.accept.split(',').some(type => type.startsWith('.')
    ? file.name.toLowerCase().endsWith(type) && (!file.type || ['application/pdf','video/quicktime'].includes(file.type))
    : file.type === type);
  if (files.length > 20 || files.some(file => !validType(file))) throw new Error('Choose up to 20 supported files for this format.');
  if (format === 'Carousel' && files.length > 1 && files.some(file => file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf')) throw new Error('Choose one PDF or a set of slide images.');
  if (files.reduce((total,file) => total + file.size, 0) > config.limit * 1024 ** 2) throw new Error(`Keep the upload under ${config.limit} MB total.`);
  const id = crypto.randomUUID();
  await mediaTransaction('readwrite', store => store.put(files, id));
  return {id, format, names:files.map(file => file.name)};
}

export const readMedia = id => mediaTransaction('readonly', store => store.get(id));
export const deleteMedia = id => mediaTransaction('readwrite', store => store.delete(id));

export async function screenshotPng(file) {
  if (file.size > 15 * 1024 ** 2) throw new Error('Choose a screenshot under 15 MB.');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', {alpha:false});
    context.fillStyle = 'white';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not read that screenshot.')), 'image/png'));
  } finally {
    image.close();
  }
}
