import { useCallback, useState } from 'react';

import { useAuth } from '../context/AuthContext';
import { getGoogleIdToken, isGoogleSignInConfigured } from '../services/googleAuthService';

/** Screen-facing Google sign-in: gets an ID token from the adapter, then starts the session. */
export default function useGoogleSignIn() {
  const { signInWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const configured = isGoogleSignInConfigured();

  const signIn = useCallback(async () => {
    setLoading(true);
    try {
      const idToken = await getGoogleIdToken();
      return await signInWithGoogle(idToken);
    } finally {
      setLoading(false);
    }
  }, [signInWithGoogle]);

  return { configured, loading, signIn };
}
