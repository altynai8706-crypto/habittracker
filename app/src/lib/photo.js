// Проверяет совместимый размер и формат сохранённой фотографии.
function validPhoto(value) {
    return value === "" || (typeof value === "string" && value.length <= 200 * 1024 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
  }

// Проверяет тип и размер выбранного локального файла.
function photoFileError(file) {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Выберите JPEG, PNG или WebP.";
    if (!file.size || file.size > 5 * 1024 * 1024) return "Размер фотографии должен быть от 1 байта до 5 МиБ.";
    return "";
  }

// Проверяет сигнатуру и обрезает локальное фото до JPEG 256 × 256.
export async function normalizePhoto(file) {
    const error = photoFileError(file);
    if (error) throw Error(error);
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
    const png = [137,80,78,71,13,10,26,10].every((byte, index) => header[index] === byte);
    const webp = String.fromCharCode(...header.slice(0,4)) === "RIFF" && String.fromCharCode(...header.slice(8,12)) === "WEBP";
    if (!({ "image/jpeg": jpeg, "image/png": png, "image/webp": webp }[file.type])) throw Error("Файл не соответствует формату изображения.");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("Не удалось прочитать фотографию."));
      reader.readAsDataURL(file);
    });
    const image = await new Promise((resolve, reject) => {
      const photo = new Image();
      photo.onload = () => resolve(photo);
      photo.onerror = () => reject(Error("Не удалось открыть изображение. Выберите другой файл."));
      photo.src = data;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw Error("В изображении нет доступных пикселей.");
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Обработка фотографии недоступна в этом браузере.");
    context.fillStyle = "#f4f3ea";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 256, 256);
    const result = canvas.toDataURL("image/jpeg", .85);
    if (!validPhoto(result)) throw Error("Не удалось уменьшить фотографию. Выберите другой файл.");
    return result;
  }
