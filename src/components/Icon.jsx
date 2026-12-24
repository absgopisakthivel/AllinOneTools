import {
  Braces,
  Calculator,
  Combine,
  EyeOff,
  FileDiff,
  FileStack,
  Images,
  Minimize2,
  Percent,
  Type,
  Wrench,
} from "lucide-react";

const icons = {
  Braces,
  Calculator,
  Combine,
  EyeOff,
  FileDiff,
  FileStack,
  Images,
  Minimize2,
  Percent,
  Type,
};

export default function Icon({ name, ...props }) {
  const C = icons[name] || Wrench;
  return <C aria-hidden="true" {...props} />;
}