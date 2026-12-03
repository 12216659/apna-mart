// Applies backend validation errors to a react-hook-form instance.
// `codeToField` maps known error codes to { field, messageKey } so the message is shown in the
// user's language (e.g. USERNAME_TAKEN → username: auth.usernameTaken).
export function applyServerErrors(error, setError, t, codeToField = {}) {
  let applied = false;
  const known = codeToField[error?.code];
  if (known) {
    setError(known.field, { type: 'server', message: t(known.messageKey) });
    return true;
  }
  Object.entries(error?.fieldErrors || {}).forEach(([field, message]) => {
    setError(field, { type: 'server', message });
    applied = true;
  });
  return applied;
}
