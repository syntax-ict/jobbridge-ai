import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

interface MockAuthState {
  user: { email: string } | null;
  isEmailVerified: boolean;
  signInWithGoogleImpl: () => Promise<void>;
}

async function loadAuthPanelWithMockedAuth(mockState: MockAuthState) {
  const authPanelPath = path.resolve(process.cwd(), 'src/components/auth/AuthPanel.tsx');

  // Bundle AuthPanel.tsx in-memory while intercepting AuthContext & ApplicantJourneyPanel
  // so importing Firebase SDK / testFirestoreConnection() is avoided in Node unit tests.
  const bundleResult = await esbuild.build({
    entryPoints: [authPanelPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'lucide-react'],
    plugins: [
      {
        name: 'mock-auth-and-journey',
        setup(build) {
          build.onResolve({ filter: /AuthContext(\.tsx)?$/ }, () => ({
            path: 'mock-auth-context',
            namespace: 'mock-ns',
          }));
          build.onResolve({ filter: /ApplicantJourneyPanel(\.tsx)?$/ }, () => ({
            path: 'mock-journey-panel',
            namespace: 'mock-ns',
          }));
          build.onLoad({ filter: /^mock-auth-context$/, namespace: 'mock-ns' }, () => ({
            contents: `
              export function useAuth() {
                return globalThis.__JOBBRIDGE_MOCK_AUTH_GETTER__();
              }
            `,
            loader: 'js',
          }));
          build.onLoad({ filter: /^mock-journey-panel$/, namespace: 'mock-ns' }, () => ({
            contents: `
              export function ApplicantJourneyPanel() {
                return null;
              }
            `,
            loader: 'js',
          }));
        },
      },
    ],
  });

  (globalThis as Record<string, unknown>).__JOBBRIDGE_MOCK_AUTH_GETTER__ = () => ({
    user: mockState.user,
    isEmailVerified: mockState.isEmailVerified,
    signInWithEmail: async () => {},
    signUpWithEmail: async () => {},
    signInWithGoogle: () => mockState.signInWithGoogleImpl(),
    resendVerificationEmail: async () => {},
    refreshVerificationStatus: async () => false,
  });

  const code = bundleResult.outputFiles[0]?.text;
  assert.ok(code, 'Failed to compile AuthPanel.tsx for controlled test');

  const tempTestFile = path.resolve(process.cwd(), '.tmp-auth-panel-test.mjs');
  await fs.writeFile(tempTestFile, code, 'utf8');
  try {
    const mod = (await import(`${tempTestFile}?t=${Date.now()}`)) as {
      formatAuthError: (err: unknown) => string;
      executeGoogleSignInFlow: (params: {
        isBusy: boolean;
        signInWithGoogle: () => Promise<void>;
        setBusy: (busy: boolean) => void;
        setErrorMessage: (message: string | null) => void;
        setStatusMessage: (message: string | null) => void;
      }) => Promise<void>;
      AuthPanel: React.ComponentType;
    };
    return { mod, cleanup: () => fs.unlink(tempTestFile).catch(() => {}) };
  } catch (err) {
    await fs.unlink(tempTestFile).catch(() => {});
    throw err;
  }
}

async function runControlledGoogleSignInTests(): Promise<void> {
  const mockState: MockAuthState = {
    user: null,
    isEmailVerified: false,
    signInWithGoogleImpl: async () => {},
  };

  const { mod, cleanup } = await loadAuthPanelWithMockedAuth(mockState);
  try {
    const { formatAuthError, executeGoogleSignInFlow, AuthPanel } = mod;

    // 1. Verify formatAuthError mappings for Google popup errors & existing auth errors
    assert.ok(
      formatAuthError({ code: 'auth/popup-closed-by-user' })
        .toLowerCase()
        .includes('cancelled')
    );
    assert.ok(
      formatAuthError({ code: 'auth/cancelled-popup-request' })
        .toLowerCase()
        .includes('cancelled')
    );
    assert.ok(
      formatAuthError({ code: 'auth/popup-blocked' })
        .toLowerCase()
        .includes('popup was blocked')
    );
    assert.ok(
      formatAuthError({ code: 'auth/unauthorized-domain' })
        .toLowerCase()
        .includes('not authorized')
    );
    assert.ok(
      formatAuthError({ code: 'auth/account-exists-with-different-credential' })
        .toLowerCase()
        .includes('different sign-in method')
    );
    assert.ok(
      formatAuthError({ code: 'auth/invalid-credential' })
        .toLowerCase()
        .includes('incorrect email or password')
    );
    assert.equal(formatAuthError(new Error('Network offline')), 'Network offline');
    assert.equal(formatAuthError('unknown-value'), 'Authentication request failed.');

    // 2. Successful Google Sign-In clears messages, sets busy=true, then restores busy=false
    {
      let busy = false;
      let errorMessage: string | null = 'stale error';
      let statusMessage: string | null = 'stale status';
      let calls = 0;

      await executeGoogleSignInFlow({
        isBusy: busy,
        signInWithGoogle: async () => {
          calls += 1;
          assert.equal(busy, true, 'busy must be true while signInWithGoogle is active');
          assert.equal(errorMessage, null);
          assert.equal(statusMessage, null);
        },
        setBusy: (v) => {
          busy = v;
        },
        setErrorMessage: (m) => {
          errorMessage = m;
        },
        setStatusMessage: (m) => {
          statusMessage = m;
        },
      });

      assert.equal(calls, 1);
      assert.equal(busy, false, 'busy must be restored to false after success');
      assert.equal(errorMessage, null);
    }

    // 3. Repeated click while busy=true is ignored cleanly
    {
      let busy = true;
      let calls = 0;
      let errorMessage: string | null = 'existing error';
      let statusMessage: string | null = null;

      await executeGoogleSignInFlow({
        isBusy: busy,
        signInWithGoogle: async () => {
          calls += 1;
        },
        setBusy: (v) => {
          busy = v;
        },
        setErrorMessage: (m) => {
          errorMessage = m;
        },
        setStatusMessage: (m) => {
          statusMessage = m;
        },
      });

      assert.equal(calls, 0, 'Duplicate click while busy must not invoke signInWithGoogle');
      assert.equal(busy, true);
      assert.equal(errorMessage, 'existing error');
      assert.equal(statusMessage, null);
    }

    // 4. Popup cancellation (auth/popup-closed-by-user) sets alert error and restores busy=false
    {
      const uiState: {
        busy: boolean;
        errorMessage: string | null;
        statusMessage: string | null;
      } = {
        busy: false,
        errorMessage: null,
        statusMessage: null,
      };

      await executeGoogleSignInFlow({
        isBusy: uiState.busy,
        signInWithGoogle: async () => {
          const err = new Error('Firebase: Error (auth/popup-closed-by-user).') as Error & {
            code: string;
          };
          err.code = 'auth/popup-closed-by-user';
          throw err;
        },
        setBusy: (v) => {
          uiState.busy = v;
        },
        setErrorMessage: (m) => {
          uiState.errorMessage = m;
        },
        setStatusMessage: (m) => {
          uiState.statusMessage = m;
        },
      });

      assert.equal(uiState.busy, false, 'busy must be restored to false after popup cancellation');
      assert.equal(typeof uiState.errorMessage, 'string');
      assert.ok(uiState.errorMessage?.includes('Google sign-in was cancelled'));
      assert.equal(uiState.statusMessage, null);
    }

    // 5. Popup blocked (auth/popup-blocked) sets browser alert message and restores busy=false, allowing retry
    {
      const uiState: {
        busy: boolean;
        errorMessage: string | null;
        statusMessage: string | null;
      } = {
        busy: false,
        errorMessage: null,
        statusMessage: null,
      };
      let attempts = 0;

      await executeGoogleSignInFlow({
        isBusy: uiState.busy,
        signInWithGoogle: async () => {
          attempts += 1;
          const err = new Error('Firebase: Error (auth/popup-blocked).') as Error & { code: string };
          err.code = 'auth/popup-blocked';
          throw err;
        },
        setBusy: (v) => {
          uiState.busy = v;
        },
        setErrorMessage: (m) => {
          uiState.errorMessage = m;
        },
        setStatusMessage: (m) => {
          uiState.statusMessage = m;
        },
      });

      assert.equal(uiState.busy, false);
      assert.equal(typeof uiState.errorMessage, 'string');
      assert.ok(uiState.errorMessage?.includes('popup was blocked by your browser'));

      // Subsequent retry after failure succeeds cleanly
      await executeGoogleSignInFlow({
        isBusy: uiState.busy,
        signInWithGoogle: async () => {
          attempts += 1;
        },
        setBusy: (v) => {
          uiState.busy = v;
        },
        setErrorMessage: (m) => {
          uiState.errorMessage = m;
        },
        setStatusMessage: (m) => {
          uiState.statusMessage = m;
        },
      });

      assert.equal(attempts, 2);
      assert.equal(uiState.busy, false);
      assert.equal(uiState.errorMessage, null);
    }

    // 6. Render real AuthPanel in signed-out state and unverified-email gate state
    mockState.user = null;
    mockState.isEmailVerified = false;
    const signedOutHtml = renderToStaticMarkup(React.createElement(AuthPanel));
    assert.ok(signedOutHtml.includes('Sign In with Email'));
    assert.ok(signedOutHtml.includes('Continue with Google'));
    assert.ok(signedOutHtml.includes('Create Account'));

    mockState.user = { email: 'unverified.test@jobbridge-example.test' };
    mockState.isEmailVerified = false;
    const unverifiedHtml = renderToStaticMarkup(React.createElement(AuthPanel));
    assert.ok(unverifiedHtml.includes('Verify Your Email Address to Unlock the Dashboard'));
    assert.ok(unverifiedHtml.includes('unverified.test@jobbridge-example.test'));
    assert.ok(unverifiedHtml.includes('Resend Verification Email'));

    // 7. Verify AuthPanel.tsx button wiring has no raw unguarded signInWithGoogle() click handler
    const rawSource = await fs.readFile(
      path.resolve(process.cwd(), 'src/components/auth/AuthPanel.tsx'),
      'utf8'
    );
    assert.ok(rawSource.includes('onClick={() => void handleGoogleSignIn()}'));
    assert.ok(!rawSource.includes('onClick={() => void signInWithGoogle()}'));
    assert.ok(rawSource.includes('role="alert"'));

    console.log(
      'PASS [AUTH-GOOGLE-FLOW] Controlled Google Sign-In error handling, busy-state guard, retry recovery, and AuthPanel rendering checks passed.'
    );
  } finally {
    await cleanup();
    delete (globalThis as Record<string, unknown>).__JOBBRIDGE_MOCK_AUTH_GETTER__;
  }
}

runControlledGoogleSignInTests().catch((err) => {
  console.error('Google Sign-In controlled test failed:', err);
  process.exit(1);
});
