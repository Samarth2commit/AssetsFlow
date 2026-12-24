import React from 'react';
import { Check, Dot } from 'lucide-react';

const RULES = [['8 characters', /.{8,}/], ['A capital letter', /[A-Z]/], ['A small letter', /[a-z]/], ['A number', /[0-9]/]];
export const meetsRules = (password) => RULES.every(([, test]) => test.test(password));

export const PasswordRules = ({ password }) => (
  <ul aria-label="Password rules" className="grid grid-cols-2 gap-1 text-xs">
    {RULES.map(([label, test]) => {
      const met = test.test(password);
      const Icon = met ? Check : Dot;
      return <li key={label} className={`flex items-center gap-1 ${met ? 'text-success' : 'text-muted'}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}<span className="sr-only">{met ? ', met' : ', not met'}</span></li>;
    })}
  </ul>
);

export default PasswordRules;
