import React from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-primary text-white hover:bg-primary-hover',
  secondary: 'border border-line-strong bg-surface text-fg hover:bg-sunken',
  ghost: 'text-fg hover:bg-sunken',
  frame: 'text-frame-text hover:bg-frame-hover hover:text-white focus-visible:outline-white',
  danger: 'border border-danger-line bg-danger-soft text-danger hover:border-danger',
};
const SIZES = { md: 'h-10 px-4', sm: 'h-9 px-3', icon: 'h-10 w-10' };

const classes = (variant, size, className) =>
  `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium transition-colors
   disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;

/** Pass `to` to get a link that looks like a button. Icon-only buttons need an aria-label. */
export const Button = ({ variant = 'secondary', size = 'md', icon: Icon, loading = false, to, className = '', children, ...props }) => {
  const content = (
    <>
      {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
      {children}
    </>
  );
  if (to) return <Link to={to} className={classes(variant, size, className)} {...props}>{content}</Link>;
  return (
    <button type="button" className={classes(variant, size, className)} {...props} disabled={props.disabled || loading}>
      {content}
    </button>
  );
};

export default Button;
