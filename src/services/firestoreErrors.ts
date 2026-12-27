export function isPermissionDenied(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    return code === 'permission-denied' || code.endsWith('/permission-denied');
  }
  return false;
}

export function describeFirestoreError(error: unknown): string {
  if (isPermissionDenied(error)) {
    return 'Firestore denied this request. If the database rules are still locked, deploy the project rules with: firebase deploy --only firestore:rules';
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong while talking to Firestore.';
}
