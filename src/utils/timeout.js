class TimeoutError extends Error {
  constructor(message = "Audit timed out.") {
    super(message);
    this.name = "TimeoutError";
    this.statusCode = 408;
  }
}

function withTimeout(promise, timeoutMs, message) {
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new TimeoutError(message)), timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

module.exports = {
  TimeoutError,
  withTimeout
};
