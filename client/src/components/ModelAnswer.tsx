import { Lightbulb } from 'lucide-react';

// The answer a strong candidate would give, written by AI from the question alone once it has been answered.
// Technical questions get the correct answer; behavioral and HR questions get an example of a well-structured answer.
export function ModelAnswer({ text, index, technical, open = true }: { text: string; index: number; technical: boolean; open?: boolean }) {
  const title = `${technical ? 'Correct answer' : 'Example answer'} · Question ${index + 1}`;
  return <details className="model-answer" open={open} aria-label={title}>
    <summary><Lightbulb size={16} aria-hidden="true" /> {title}</summary>
    <p>{text}</p>
    <p className="model-answer-note">{technical
      ? 'Written by AI from the question; double-check important facts.'
      : 'An example of a well-structured answer. In a real interview, use your own experience.'}</p>
  </details>;
}
