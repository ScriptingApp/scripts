/** The newest screenshot that lives on this device. */
export async function latestScreenshot(): Promise<UIImage | null> {
  try {
    const assets = await Photos.fetchAssets({
      mediaType: "image",
      mediaSubtypes: ["photoScreenshot"],
      sortBy: "creationDate",
      ascending: false,
      limit: 3,
    })
    for (const asset of assets) {
      const payload = await asset.requestImageData()
      if (payload == null) continue
      const image = UIImage.fromData(payload.data)
      if (image != null) return image
    }
  } catch (e) {
    console.warn("latest screenshot failed", e)
  }
  return null
}

export async function pickFromLibrary(): Promise<UIImage | null> {
  try {
    const results = await Photos.pick({ limit: 1 })
    if (results == null || results.length === 0) return null
    return await results[0].uiImage()
  } catch (e) {
    console.warn("pick failed", e)
    return null
  }
}

export async function fromClipboard(): Promise<UIImage | null> {
  try {
    if (!(await Pasteboard.hasImages)) return null
    return await Pasteboard.getImage()
  } catch (e) {
    console.warn("clipboard read failed", e)
    return null
  }
}

export async function copyToClipboard(image: UIImage): Promise<boolean> {
  try {
    const png = image.toPNGData()
    const clean = png != null ? (UIImage.fromData(png) ?? image) : image
    await Pasteboard.setImage(clean)
    return true
  } catch (e) {
    console.warn("clipboard write failed", e)
    return false
  }
}

export async function saveToPhotos(image: UIImage): Promise<boolean> {
  const data = image.toPNGData()
  if (data == null) return false
  try {
    return await Photos.savePhoto(data)
  } catch (e) {
    console.warn("save failed", e)
    return false
  }
}

export async function shareImage(image: UIImage): Promise<boolean> {
  try {
    return await ShareSheet.present([image])
  } catch (e) {
    console.warn("share failed", e)
    return false
  }
}
