// Número de série repetido em produtos diferentes: pergunta qual aparelho é antes de seguir.
import { useState } from "react";
import { normalizeCode, serialMatches } from "../domain/core";
import type { Serial } from "../domain/types";
import { useCtx } from "../session";
import { Btn, Modal } from "./ui";

interface Question { code: string; options: Serial[]; answer: (key: string) => void }

export function usePickSerial() {
  const ctx = useCtx();
  const [question, setQuestion] = useState<Question | null>(null);

  /**
   * Troca cada número lido pela identificação do aparelho e chama `done`.
   * `fits` limita aos aparelhos que fazem sentido na tela; se só um servir, não pergunta.
   */
  const pickAll = (codes: string[], done: (keys: string[]) => void, fits?: (s: Serial) => boolean) => {
    const keys: string[] = [];
    const step = (i: number) => {
      if (i >= codes.length) return done(keys);
      const code = normalizeCode(codes[i]);
      const all = code ? serialMatches(ctx.db, code) : [];
      const fitting = fits ? all.filter(fits) : all;
      const options = fitting.length ? fitting : all;
      const answer = (key: string) => { setQuestion(null); keys.push(key); step(i + 1); };
      if (options.length > 1) return setQuestion({ code, options, answer });
      keys.push(options[0]?.serial ?? code);
      step(i + 1);
    };
    step(0);
  };
  const pick = (code: string, done: (key: string) => void, fits?: (s: Serial) => boolean) => pickAll([code], (k) => done(k[0]), fits);

  const chooser = question && (
    <Modal title={`Série ${question.code}: qual produto?`} onClose={() => setQuestion(null)}>
      <p className="mb-3 text-sm text-slate-600">Este número existe em mais de um produto.</p>
      <div className="flex flex-col gap-2">
        {question.options.map((s) => {
          const prod = ctx.db.products.find((x) => x.id === s.productId);
          const place = ctx.db.locations.find((l) => l.id === s.locationId)?.name ?? s.custody;
          return <Btn key={s.id} variant="secondary" className="!justify-start text-left" onClick={() => question.answer(s.serial)}>{prod?.code} · {prod?.name}{place ? ` — ${place}` : ""}</Btn>;
        })}
      </div>
    </Modal>
  );
  return { pick, pickAll, chooser };
}
