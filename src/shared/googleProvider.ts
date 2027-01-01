import { GoogleAuthProvider } from 'firebase/auth';

/**
 * Google for signing in to the Hub, always with its "Choose an account" list
 * (#google-choice). Signing out of the Hub does not sign the browser out of
 * Google, so without this Google reuses the last account and never asks.
 */
export function googleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}
