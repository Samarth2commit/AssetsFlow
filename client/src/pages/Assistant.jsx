import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import api from '../services/api';
import { errorMessage, formatSlot } from '../services/format';
import Page from '../layouts/Page';
import { AssetTag, Badge, Button, Card, Input } from '../components/ui';

const LATER = [
  ['Free conversation', 'Questions in any wording, with follow-ups. This needs an AI model.'],
  ['Repair help from a photo', 'Suggest the fault and priority from a picture of the damage.'],
];

const Examples = ({ questions, onAsk, disabled }) => (
  <ul className="space-y-1">
    {questions.map((question) => (
      <li key={question}>
        <button type="button" disabled={disabled} onClick={() => onAsk(question)} className="min-h-10 w-full rounded-control px-3 py-2 text-left text-sm text-primary hover:bg-sunken disabled:opacity-60">
          {question}
        </button>
      </li>
    ))}
  </ul>
);

const Answer = ({ answer, onAsk, busy }) => (
  <div className="space-y-3">
    <p className="text-sm">{answer.text}</p>
    {answer.note && <p className="text-sm text-warning">{answer.note}</p>}
    {answer.items.length > 0 && (
      <ul className="divide-y divide-line rounded-control border border-line">
        {answer.items.map((item, i) => (
          <li key={`${item.link}-${i}`}>
            <Link to={item.link} className="block px-3 py-2 text-sm hover:bg-sunken">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{item.tag && <AssetTag>{item.tag}</AssetTag>}{item.title}</span>
              {(item.detail || item.at) && <span className="mt-0.5 block break-words text-muted">{[item.detail, item.at && formatSlot(...item.at)].filter(Boolean).join(', ')}</span>}
            </Link>
          </li>
        ))}
      </ul>
    )}
    {answer.total > answer.items.length && <p className="text-sm text-muted">Showing {answer.items.length} of {answer.total}.</p>}
    {answer.more && (
      <Link to={answer.more.link} className="inline-flex min-h-6 items-center gap-1 text-sm font-medium text-primary underline underline-offset-2">
        {answer.more.label}<ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    )}
    {answer.examples && <Examples questions={answer.examples} onAsk={onAsk} disabled={busy} />}
  </div>
);

/** A demo: common questions are answered by rules on the server. Nothing is sent to an AI service. */
export const Assistant = () => {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState([]);
  const latest = useRef(null);
  const { data: examples = [] } = useQuery({
    queryKey: ['assistant-examples'],
    queryFn: async () => (await api.get('/api/assistant/examples')).data.data.examples,
  });
  const send = useMutation({
    mutationFn: async (text) => (await api.post('/api/assistant/ask', { question: text, offset: new Date().getTimezoneOffset() })).data.data,
    onSuccess: (answer, text) => { setTurns((all) => [...all, { question: text, answer }]); setQuestion(''); },
  });
  const ask = (text) => { if (text.trim().length > 1 && !send.isPending) send.mutate(text.trim()); };

  useEffect(() => { latest.current?.scrollIntoView({ block: 'nearest' }); }, [turns.length]);

  return (
    <Page title="Assistant" description="Ask about assets, returns, repairs, bookings and service">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface px-4 py-3 text-sm">
        <Badge tone="warning">Demo</Badge>
        <p className="min-w-0 flex-1 basis-64">This is an early version. It answers common questions from your live records, using fixed rules. Free conversation is planned.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Your questions" className="min-w-0 self-start lg:col-span-2">
          <div role="log" aria-label="Answers" className="space-y-6">
            {turns.length === 0 && !send.isPending && <p className="py-6 text-center text-sm text-muted">Type a question below, or choose an example.</p>}
            {turns.map((turn, i) => (
              <div key={i} ref={i === turns.length - 1 ? latest : null} className="scroll-mt-20 space-y-3">
                <p className="ml-auto w-fit max-w-[85%] break-words rounded-card bg-primary px-3 py-2 text-sm text-white">{turn.question}</p>
                <Answer answer={turn.answer} onAsk={ask} busy={send.isPending} />
              </div>
            ))}
            {send.isPending && <p className="text-sm text-muted">Looking that up…</p>}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="mt-6 flex items-end gap-2 border-t border-line pt-4">
            <Input label="Question" className="min-w-0 flex-1" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} autoComplete="off" placeholder="What is overdue this week?" />
            <Button type="submit" disabled={question.trim().length < 2 || send.isPending}>Ask</Button>
          </form>
          {send.error && <p role="alert" className="mt-3 text-sm text-danger">{errorMessage(send.error, 'The question could not be sent. Check your connection.')}</p>}
        </Card>
        <div className="min-w-0 space-y-6">
          {examples.length > 0 && <Card title="Questions you can ask"><Examples questions={examples} onAsk={ask} disabled={send.isPending} /></Card>}
          <Card title="Coming later">
            <ul className="space-y-3 text-sm">
              {LATER.map(([name, about]) => <li key={name}><p className="font-medium">{name}</p><p className="mt-0.5 text-muted">{about}</p></li>)}
            </ul>
          </Card>
        </div>
      </div>
    </Page>
  );
};

export default Assistant;
