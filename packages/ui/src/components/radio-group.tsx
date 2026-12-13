import { RadioGroup as MuxRadioGroup, type RadioGroupProps } from '@muxui/react';
import type { Ref } from 'react';
import { radioChoice, useKeptChoice } from './kept-choice.ts';

export type { RadioGroupProps, RadioOption } from '@muxui/react';

/**
 * Mux UI's RadioGroup, generic over its values as Mux's is (`onChange`'s parameter or a type argument picks
 * `T`), keeping a radio chosen before the page hydrated (kept-choice.ts); its RadioFields read the group's
 * state. Always controlled, also before anything is chosen, so a group with no default never changes from
 * uncontrolled to controlled: React Aria's "no radio chosen" is null, which Mux UI hands on unchanged but
 * types as a value only (Mux gap), so the null is typed as one here.
 */
export function RadioGroup<T extends string = string>({
  ref,
  value,
  defaultValue,
  onChange,
  ...props
}: RadioGroupProps<T> & { ref?: Ref<HTMLDivElement> }) {
  const [kept, root] = useKeptChoice({ value, defaultValue, onChange, locked: props.disabled || props.readOnly }, radioChoice<T>(), ref);
  return <MuxRadioGroup<T> {...props} ref={root} value={kept.value ?? (null as unknown as T)} onChange={kept.onChange} />;
}
