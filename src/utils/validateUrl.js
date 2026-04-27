function validateUrl(value) {
  if (!value || typeof value !== "string") {
    return { valid: false, error: "URL is required." };
  }

  try {
    const url = new URL(value);

    if (!["http:", "https:"].includes(url.protocol)) {
      return { valid: false, error: "URL must use http or https." };
    }

    return { valid: true, url: url.toString() };
  } catch {
    return { valid: false, error: "URL is invalid." };
  }
}

module.exports = validateUrl;
