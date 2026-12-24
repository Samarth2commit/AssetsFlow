import React, { useId } from 'react';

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
