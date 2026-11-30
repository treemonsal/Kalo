/**
 * One progress line for every mode: a single plain fill. How many cards sit or wait is shown in words and counters,
 * so the line only answers «how far am I».
 */
export default function ProgressLine({ progress }: { progress: number }) {
  return <div className="meter progress-line" aria-hidden="true"><i style={{ width: Math.max(0, Math.min(1, progress)) * 100 + "%" }} /></div>;
}
