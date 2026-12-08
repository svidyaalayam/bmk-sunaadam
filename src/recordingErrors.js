export function getMicrophoneAccessErrorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Microphone access was denied. Allow microphone access for this site in your browser, then try again.";
    case "NotFoundError":
      return "No microphone was found. Connect a microphone and try again.";
    case "NotReadableError":
      return "The microphone is unavailable or being used by another app. Close other apps using it and try again.";
    case "OverconstrainedError":
      return "The selected microphone is unavailable. Choose another microphone and try again.";
    case "SecurityError":
      return "Microphone access requires a secure page (HTTPS or localhost).";
    default:
      return error instanceof Error
        ? error.message
        : "Could not access the microphone. Check browser permissions and try again.";
  }
}
