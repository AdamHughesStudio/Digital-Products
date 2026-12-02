import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, IconButton, Row, T, styles as ui } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { isEmail, sendSignInCode, verifySignInCode } from '@/lib/cloud';
import { haptic } from '@/lib/haptics';
import { acceptTerms } from '@/lib/terms';

const RESEND_AFTER = 30;
// matches Email OTP length in Supabase, under Authentication, Sign In / Providers, Email
const CODE_LENGTH = 8;

/**
 * Sign in or sign up with a code sent by email. A typed code rather than a link, so it works
 * inside the Home Screen app, where a link in Mail would open Safari instead.
 */
export function SignIn({ mode, onBack, onSignedIn }: { mode: 'signup' | 'login'; onBack: () => void; onSignedIn: () => void | Promise<void> }) {
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  // new accounts agree to the terms here; existing ones are asked once inside the app
  const [agreed, setAgreed] = useState(mode === 'login');

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async () => {
    if (!isEmail(email) || !agreed || busy) return;
    setBusy(true);
    setError(null);
    const r = await sendSignInCode(email, mode === 'signup');
    setBusy(false);
    if (!r.ok) return setError(r.error);
    haptic.success();
    setCode('');
    setStage('code');
    setWait(RESEND_AFTER);
  };

  const digits = code.replace(/\D/g, '');
  const verify = async () => {
    if (digits.length < CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    const r = await verifySignInCode(email, digits);
    if (!r.ok) {
      setBusy(false);
      haptic.warn();
      return setError(r.error);
    }
    if (mode === 'signup') await acceptTerms();
    await onSignedIn();
    setBusy(false);
  };

  const back = () => {
    setError(null);
    if (stage === 'code') setStage('email');
    else onBack();
  };

  return (
    <View style={ui.screen}>
      <View style={[ui.contentWidth, ui.padded, { paddingTop: insets.top + 8 }]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconButton icon="chevron-back" label="Back" onPress={back} />
        </Row>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[ui.contentWidth, ui.padded]}>
          {stage === 'email' ? (
            <>
              <T variant="display" accessibilityRole="header" style={{ marginTop: space.xl }}>{mode === 'login' ? 'Welcome back' : 'What’s your email?'}</T>
              <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
                {mode === 'login'
                  ? 'Enter the email you signed up with and we’ll send you a code to log in.'
                  : 'We’ll send you a code to set up your account. No password to remember.'}
              </T>
              <View style={{ marginTop: space.xl }}>
                <Field
                  label="Email"
                  value={email}
                  onChangeText={(v) => { setEmail(v); setError(null); }}
                  placeholder="you@example.com"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={send}
                  autoFocus
                  error={!!error}
                  hint={error ?? undefined}
                />
              </View>
              {mode === 'signup' ? (
                <Pressable
                  onPress={() => { haptic.select(); setAgreed(!agreed); }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agreed }}
                  accessibilityLabel="I’m 18 or over and agree to the PlusFore terms of use and privacy policy"
                  // the two links inside the row are offered as actions, as a screen reader reads the row as one
                  accessibilityActions={[{ name: 'terms', label: 'Read the terms of use' }, { name: 'privacy', label: 'Read the privacy policy' }]}
                  onAccessibilityAction={(e) => router.push((e.nativeEvent.actionName === 'terms' ? '/legal/terms' : '/legal/privacy') as never)}
                  style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start', marginTop: space.lg - 10, minHeight: 44 }}>
                  {/* the box sits in a 44pt square, pulled back by the negative margins so the row looks the same */}
                  <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginRight: -10 }}>
                    <Ionicons name={agreed ? 'checkbox' : 'square-outline'} size={24} color={agreed ? colors.sageDeep : colors.textMuted} />
                  </View>
                  <T variant="small" color={colors.textMuted} style={{ flex: 1, marginTop: 10 }}>
                    I’m 18 or over and agree to the{' '}
                    <T variant="smallStrong" color={colors.text} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/legal/terms' as never)}>terms of use</T>
                    {' '}and{' '}
                    <T variant="smallStrong" color={colors.text} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/legal/privacy' as never)}>privacy policy</T>
                    , including no abuse or objectionable content.
                  </T>
                </Pressable>
              ) : null}
            </>
          ) : (
            <>
              <T variant="display" accessibilityRole="header" style={{ marginTop: space.xl }}>Check your email</T>
              <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
                We’ve sent a code to <T variant="bodyStrong">{email.trim().toLowerCase()}</T>. It can take a minute to arrive, so check your junk folder too.
              </T>
              <View style={{ marginTop: space.xl }}>
                <Field
                  label="Code"
                  value={code}
                  onChangeText={(v) => {
                    const d = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
                    setCode(d);
                    setError(null);
                  }}
                  placeholder="12345678"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  returnKeyType="go"
                  onSubmitEditing={() => verify()}
                  autoFocus
                  error={!!error}
                  hint={error ?? undefined}
                  style={{ fontSize: 24, letterSpacing: 6, fontVariant: ['tabular-nums'] }}
                />
              </View>
              <Row gap={space.lg} style={{ marginTop: space.lg }}>
                <Pressable onPress={wait > 0 ? undefined : send} accessibilityRole="button" disabled={wait > 0 || busy} hitSlop={8}>
                  <T variant="smallStrong" color={wait > 0 ? colors.textFaint : colors.text}>
                    {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
                  </T>
                </Pressable>
                <Pressable onPress={back} accessibilityRole="button" hitSlop={8}>
                  <T variant="smallStrong" color={colors.text}>Use a different email</T>
                </Pressable>
              </Row>
            </>
          )}
        </View>
      </ScrollView>
      <View style={[ui.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={ui.contentWidth}>
          {stage === 'email' ? (
            <Button title="Send my code" disabled={!isEmail(email) || !agreed} loading={busy} onPress={send} />
          ) : (
            <Button title={mode === 'login' ? 'Log in' : 'Continue'} disabled={digits.length < CODE_LENGTH} loading={busy} onPress={() => verify()} />
          )}
        </View>
      </View>
    </View>
  );
}
