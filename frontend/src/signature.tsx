import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';

type Point = { x: number; y: number };
export type Signature = Point[][];

function draw(canvas: HTMLCanvasElement, signature: Signature) {
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.lineWidth = 4;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = '#153843';
  for (const stroke of signature) {
    const first = stroke[0];
    if (!first) continue;
    context.beginPath();
    context.moveTo(first.x * canvas.width / 1000, first.y * canvas.height / 1000);
    for (const point of stroke.slice(1)) {
      context.lineTo(point.x * canvas.width / 1000, point.y * canvas.height / 1000);
    }
    context.stroke();
  }
}

export function hasSignature(signature: Signature) {
  return signature.some(stroke => stroke.some(point =>
    Math.hypot(point.x - stroke[0].x, point.y - stroke[0].y) >= 12));
}

export function SignaturePad({ value, onChange }: { value: Signature; onChange?: (value: Signature) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const ink = useRef<Signature>(value);

  useEffect(() => {
    ink.current = value;
    if (canvas.current) draw(canvas.current, value);
  }, [value]);

  function position(event: PointerEvent<HTMLCanvasElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = (p: number, start: number, size: number) =>
      Math.round(Math.max(0, Math.min(1000, (p - start) / size * 1000)));
    return { x: scale(event.clientX, box.left, box.width), y: scale(event.clientY, box.top, box.height) };
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!onChange || pointer.current !== null || event.button !== 0 || ink.current.length >= 40 ||
        ink.current.reduce((sum, stroke) => sum + stroke.length, 0) >= 4000) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    ink.current = [...ink.current, [position(event)]];
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== event.pointerId) return;
    const stroke = ink.current.at(-1);
    if (!stroke || stroke.length >= 1000 || ink.current.reduce((sum, line) => sum + line.length, 0) >= 4000) return;
    const next = position(event);
    const previous = stroke.at(-1)!;
    if (next.x === previous.x && next.y === previous.y) return;
    stroke.push(next);
    draw(event.currentTarget, ink.current);
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== event.pointerId) return;
    move(event);
    pointer.current = null;
    ink.current = ink.current.filter(stroke => stroke.length > 1);
    onChange?.(ink.current);
  }

  return <div className="signature-pad">
    <canvas width={1000} height={280} ref={canvas} role="img"
      aria-label={onChange ? 'Área para desenhar a assinatura' : 'Assinatura do cliente'}
      className={onChange ? 'signature-editable' : undefined}
      onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={end} onLostPointerCapture={end} />
    {onChange && <button type="button" onClick={() => {
      pointer.current = null;
      onChange([]);
    }} disabled={!value.length}>Limpar assinatura</button>}
  </div>;
}
