import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Label, control, hint and error, wired together for screen readers. */
const withField = (render) => ({ label, hint, error, className = '', ...props }) => {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
          {label}{props.required && <span className="text-danger" aria-hidden="true"> *</span>}
        </label>
      )}
      {render({ ...props, id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? noteId : undefined })}
      {(error || hint) && <p id={noteId} className={`mt-1.5 text-xs ${error ? 'text-danger' : 'text-muted'}`}>{error || hint}</p>}
    </div>
  );
};

export const Input = withField((props) => <input {...props} className="control h-10" />);
export const Textarea = withField((props) => <textarea rows={3} {...props} className="control py-2" />);
export const Select = withField(({ children, ...props }) => <select {...props} className="control h-10">{children}</select>);

const PasswordControl = (props) => {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className="control h-10 pr-11" />
      <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-control text-muted hover:text-fg">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
};
export const PasswordInput = withField((props) => <PasswordControl {...props} />);
