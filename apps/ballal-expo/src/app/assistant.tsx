import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SupportAvatar } from '@/components/SupportAvatar';
import { ProTile } from '@/components/ProTile';
import { FadeIn, Pressy, styles } from '@/components/ui';
import { searchPros, type ProCard } from '@/lib/api';
import { bestAnswers, COMPANY, FAQ, looksLikeProSearch, smallTalk, type Faq } from '@/lib/knowledge';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { C, F, brandGradient } from '@/lib/theme';

type Msg =
  | { id: string; from: 'me'; text: string }
  | { id: string; from: 'bot'; text: string; links?: { label: string; href: string }[]; pros?: ProCard[]; chips?: string[] };

const SUGGESTIONS = [
  'Comment passer une commande ?',
  'Comment suivre ma commande ?',
  'Comment vendre sur Bitiki ?',
  'Comment booster mon article ?',
  'Comment avoir le badge vérifié ?',
  'Comment marche l’achat groupé ?',
  'Comment devenir livreur ?',
  'Comment gagner des points de fidélité ?',
  'Je cherche un plombier',
  'Rédige une description pour mon article',
  'Comment éviter les arnaques ?',
  'Qui a créé Bitiki ?',
];
/** Questions à proposer après une réponse : liées au sujet, sinon d'autres questions utiles pas encore posées. */
function nextChips(question: string, history: Msg[]): string[] {
  const asked = new Set(history.filter((m) => m.from === 'me').map((m) => m.text));
  asked.add(question);
  const related = bestAnswers(question, 3).map((f) => f.q);
  const pool = [...related, ...SUGGESTIONS].filter((q, i, a) => !asked.has(q) && a.indexOf(q) === i);
  return pool.slice(0, 3);
}

let seq = 0;
const nid = () => `m${++seq}`;

/** Chatbot Bitiki : répond aux questions sur l'application, Amadou Technology et son fondateur, et trouve des pros. */
export default function Assistant() {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const first = (profile?.fullName ?? '').split(' ')[0];
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => [
    {
      id: 'welcome',
      from: 'bot',
      text: `${new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour'}${first ? ` ${first}` : ''} ! Je suis le Chatbot Bitiki. Posez-moi toutes vos questions : l’application, vos achats et ventes, une description d’article à rédiger, ou autre chose. Que puis-je faire pour vous ?`,
      chips: SUGGESTIONS,
    },
  ]);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  const reply = async (q: string, history: Msg[]): Promise<Msg> => {
    // 1. Politesse et petites conversations (salut, merci, ça va…).
    const talk = smallTalk(q, first);
    if (talk.reply) return { id: nid(), from: 'bot', text: talk.reply, chips: nextChips(q, history) };
    const question = talk.rest || q;
    const greeted = question !== q ? `${new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour'} ! ` : '';

    // 2. Recherche d'un professionnel : on affiche directement des profils.
    const trade = looksLikeProSearch(question);
    if (trade) {
      try {
        const pros = (await searchPros({ query: trade })).slice(0, 3);
        if (pros.length)
          return {
            id: nid(),
            from: 'bot',
            text: `${greeted}Bien sûr, voici des professionnels pour « ${trade} ». Les profils vérifiés et sponsorisés sont en premier.`,
            pros,
            links: [{ label: 'Voir tous les résultats', href: `/search?q=${encodeURIComponent(trade)}` }],
            chips: nextChips(question, history),
          };
        return {
          id: nid(),
          from: 'bot',
          text: `${greeted}Je n’ai pas encore trouvé de professionnel pour « ${trade} » dans votre pays. Essayez un autre mot, ou parcourez les catégories.`,
          links: [{ label: 'Ouvrir la recherche', href: '/search' }],
        };
      } catch {
        /* réseau : on continue */
      }
    }

    // 3. Réponse naturelle par l'IA (si une clé est configurée sur le serveur).
    try {
      const turns = [...history, { id: 'q', from: 'me', text: q } as Msg]
        .filter((m) => m.id !== 'welcome')
        .slice(-10)
        .map((m) => ({ role: m.from === 'me' ? 'user' : 'assistant', text: m.text }));
      const { data, error } = await supabase.functions.invoke('assistant', { body: { messages: turns } });
      const ai = !error && typeof data?.reply === 'string' ? (data.reply as string) : '';
      if (ai) {
        const extra = bestAnswers(question, 1)[0]?.link;
        return { id: nid(), from: 'bot', text: ai, links: extra ? [extra] : undefined, chips: nextChips(question, history) };
      }
    } catch {
      /* pas d'IA : réponses intégrées */
    }

    // 4. Réponses intégrées.
    const answers = bestAnswers(question);
    if (answers.length) {
      const m = toMsg(answers);
      if (m.from === 'bot') m.text = greeted + m.text;
      return m;
    }
    return {
      id: nid(),
      from: 'bot',
      text: `${greeted}Je ne suis pas sûre d’avoir bien compris, excusez-moi. Pouvez-vous reformuler ? Vous pouvez aussi écrire directement à notre équipe sur WhatsApp au ${COMPANY.phone}.`,
      links: [{ label: 'Écrire au support', href: '/support' }],
      chips: nextChips(question, history),
    };
  };

  const ask = async (q: string) => {
    const v = q.trim();
    if (!v || typing) return;
    setText('');
    setMsgs((m) => [...m, { id: nid(), from: 'me', text: v }]);
    setTyping(true);
    const [r] = await Promise.all([reply(v, msgs), new Promise((res) => setTimeout(res, 650))]);
    setTyping(false);
    setMsgs((m) => [...m, r]);
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#EEF3FC' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 6, paddingBottom: 14, paddingHorizontal: 12 }}>
        <View style={styles.row}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="chevron-back" size={26} color="#fff" />
          </Pressable>
          <View style={{ marginLeft: 4 }}>
            <SupportAvatar size={48} ring />
            <View style={{ position: 'absolute', right: 0, bottom: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: '#22C55E', borderWidth: 2, borderColor: '#fff' }} />
          </View>
          <View style={{ marginLeft: 10 }}>
            <Text style={{ fontFamily: F.heavy, color: '#fff', fontSize: 17 }}>Chatbot Bitiki</Text>
            <Text style={{ fontFamily: F.medium, color: 'rgba(255,255,255,0.85)', fontSize: 12.5 }}>{typing ? 'écrit…' : 'En ligne'}</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView ref={list} contentContainerStyle={{ padding: 14, gap: 10 }} onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}>
        {msgs.map((m) => (
          <FadeIn key={m.id} style={{ alignItems: m.from === 'me' ? 'flex-end' : 'flex-start', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, maxWidth: '92%' }}>
            {m.from === 'bot' ? <SupportAvatar size={28} /> : null}
            <View
              style={{
                flexShrink: 1,
                backgroundColor: m.from === 'me' ? C.primary : '#fff',
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 20,
                borderBottomRightRadius: m.from === 'me' ? 6 : 20,
                borderBottomLeftRadius: m.from === 'me' ? 20 : 6,
              }}>
              <Text style={{ fontFamily: F.medium, fontSize: 14.5, lineHeight: 21, color: m.from === 'me' ? '#fff' : C.text }}>{m.text}</Text>
            </View>
            </View>
            {m.from === 'bot' && m.pros?.length ? (
              <View style={{ width: '100%', gap: 8 }}>
                {m.pros.map((p, i) => (
                  <ProTile key={p.id} pro={p} index={i} compact />
                ))}
              </View>
            ) : null}
            {m.from === 'bot' && m.links?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {m.links.map((l) => (
                  <Pressy key={l.href} onPress={() => router.push(l.href as Href)} style={[styles.row, { backgroundColor: C.primarySoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }]}>
                    <Text style={{ fontFamily: F.bold, color: C.primary, fontSize: 13 }}>{l.label}</Text>
                    <Ionicons name="arrow-forward" size={14} color={C.primary} style={{ marginLeft: 4 }} />
                  </Pressy>
                ))}
              </View>
            ) : null}
            {m.id === 'welcome' && msgs.length === 1 ? (
              <View style={{ width: '100%', gap: 8, marginTop: 4 }}>
                <Text style={{ fontFamily: F.bold, color: C.muted, fontSize: 12.5, marginLeft: 4 }}>Questions fréquentes</Text>
                {SUGGESTIONS.map((c) => (
                  <Pressy key={c} onPress={() => ask(c)} style={[styles.row, { backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: C.border }]}>
                    <Ionicons name="help-circle-outline" size={19} color={C.primary} />
                    <Text style={{ flex: 1, marginLeft: 10, fontFamily: F.semibold, color: C.text, fontSize: 14 }}>{c}</Text>
                    <Ionicons name="chevron-forward" size={16} color={C.muted} />
                  </Pressy>
                ))}
              </View>
            ) : m.from === 'bot' && m.chips?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {m.chips.map((c) => (
                  <Pressy key={c} onPress={() => ask(c)} style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
                    <Text style={{ fontFamily: F.semibold, color: C.text, fontSize: 13 }}>{c}</Text>
                  </Pressy>
                ))}
              </View>
            ) : null}
          </FadeIn>
        ))}
        {typing ? (
          <FadeIn style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
            <SupportAvatar size={28} />
            <View style={{ backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20, borderBottomLeftRadius: 6 }}>
              <Text style={{ fontFamily: F.bold, color: C.muted, letterSpacing: 3 }}>•••</Text>
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>

      <View style={[styles.row, { padding: 10, paddingBottom: insets.bottom + 10, backgroundColor: '#fff', gap: 8 }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Écrire au Chatbot…"
          placeholderTextColor={C.muted}
          onSubmitEditing={() => ask(text)}
          returnKeyType="send"
          maxLength={300}
          style={{ flex: 1, backgroundColor: C.field, borderRadius: 24, paddingHorizontal: 16, height: 48, fontFamily: F.medium, fontSize: 15, color: C.text }}
        />
        <Pressy onPress={() => ask(text)} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: text.trim() ? C.primary : C.border, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-up" size={22} color="#fff" />
        </Pressy>
      </View>
    </KeyboardAvoidingView>
  );
}

function toMsg(answers: Faq[]): Msg {
  const [a, b] = answers;
  const links = answers.map((x) => x.link).filter((l): l is { label: string; href: string } => !!l);
  return {
    id: nid(),
    from: 'bot',
    text: a.a,
    links: links.slice(0, 2),
    chips: b ? [b.q] : FAQ.filter((f) => f.id !== a.id).slice(0, 2).map((f) => f.q),
  };
}
