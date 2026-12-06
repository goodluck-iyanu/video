import React from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const variants = {
    primary: "bg-accent text-accent-fg hover:opacity-95 border border-transparent",
    secondary: "bg-surface text-fg border border-border hover:bg-surface-elevated",
    ghost: "bg-transparent text-fg hover:bg-surface-elevated border border-transparent",
    danger: "bg-danger text-white hover:opacity-95 border border-transparent",
  };
  const sizes = {
    sm: "px-3 py-1.5 text-sm rounded-md",
    md: "px-4 py-2 text-sm font-medium rounded-lg",
    lg: "px-5 py-2.5 text-base font-medium rounded-lg",
  };

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
