import { ButtonProps } from "../types/Menu.ts";
import Icon from "./Icon.tsx";

export default function Button(props: ButtonProps) {
  // if props.rightLabel isn't a string, we default to an empty string
  const rightLabel = props.rightLabel
    ? typeof props.rightLabel === "string"
      ? props.rightLabel
      : String(props.rightLabel)
    : undefined;
  const displayColor = rightLabel && rightLabel.indexOf("#") === 0;

  return (
    <article
      className={`vui__button ${props.selected ? "selected" : ""} ${
        props.disabled ? "disabled" : ""
      }`}
    >
      <h3
        className="vui__button__title"
        data-subtitle={props.subtitle}
        style={{
          fontWeight: props.subtitle ? 700 : 500,
        }}
      >
        {props.title}
      </h3>
      {rightLabel && !displayColor && (
        <span className="vui__button__right-label">{rightLabel}</span>
      )}
      {rightLabel && displayColor && (
        <span
          className="vui__button__right-label"
          style={{ backgroundColor: rightLabel }}
        >
          {rightLabel}
        </span>
      )}
      {props.icon && !rightLabel && (
        <Icon icon={props.icon} selected={props.selected} />
      )}
    </article>
  );
}
