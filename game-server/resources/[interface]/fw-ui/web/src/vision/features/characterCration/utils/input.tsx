import React, { FocusEventHandler, useId } from "react";

const Input: React.FC<{
	label: string;
    placeholder?: string;
	value: string;
	setValue: Function;
	onBlur?: FocusEventHandler<HTMLInputElement>;
	style?: React.CSSProperties;
}> = ({ label, value, setValue, onBlur, style, placeholder }) => {
	const inputId = useId();
	return (
		<div className="inputComponent" style={style}>
			{label && <label htmlFor={inputId}>{label}</label>}
			<input placeholder={placeholder} id={inputId} value={value} onChange={e => setValue(e.currentTarget.value)} onBlur={onBlur} type="text" />
		</div>
	);
};

export default Input;
