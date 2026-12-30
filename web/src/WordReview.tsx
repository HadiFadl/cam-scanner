import { useState } from "react";
import { tr } from "../../ui/i18n";
import { correctWord, type Recognition } from "./ocr";

export function WordReview({
  result,
  save,
}: {
  result: Recognition;
  save: (next: Recognition) => void;
}) {
  const choices = result.words
    .map((word, index) => ({ word, index }))
    .filter(({ word }) => word.start !== undefined);
  const initial =
    choices.find(({ word }) => (word.confidence ?? 100) < 75) ?? choices[0];
  const [selected, select] = useState(initial?.index);
  const [text, write] = useState(initial?.word.text ?? "");
  const [error, fail] = useState("");
  if (!initial) return null;
  const current = result.words[selected ?? initial.index];
  return (
    <details className="word-review">
      <summary>{tr("Correct recognized words")}</summary>
      <p>
        {tr(
          "Corrections update search and searchable PDFs. The scan stays the same.",
        )}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          try {
            save(correctWord(result, selected ?? initial.index, text));
            fail("");
          } catch (error) {
            fail(
              tr(
                error instanceof Error
                  ? error.message
                  : "Could not save correction.",
              ),
            );
          }
        }}
      >
        <label>
          {tr("Word to review")}
          <select
            value={selected ?? initial.index}
            onChange={(event) => {
              const index = Number(event.target.value);
              select(index);
              write(result.words[index].text);
              fail("");
            }}
          >
            {choices.map(({ word, index }) => (
              <option key={index} value={index}>
                {index + 1}. {word.text}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Corrected word")}
          <input
            dir="auto"
            maxLength={120}
            value={text}
            onChange={(event) => write(event.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={text.trim() === current?.text}>
          {tr("Save correction")}
        </button>
      </form>
    </details>
  );
}
