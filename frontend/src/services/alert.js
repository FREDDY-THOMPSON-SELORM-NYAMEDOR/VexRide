const listeners = new Set();

export function subscribeAlerts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function showAlert(title, message, buttons) {
  const normalizedButtons = Array.isArray(buttons) && buttons.length > 0
    ? buttons
    : [{ text: 'OK' }];

  const payload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title: title || 'Notice',
    message: message || '',
    buttons: normalizedButtons
  };

  if (listeners.size === 0) {
    console.warn(`[Alert] ${payload.title}: ${payload.message}`);
    return;
  }

  listeners.forEach((listener) => listener(payload));
}
