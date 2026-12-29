"use client";
import { useState } from "react";
import { Choice } from "../../components/choice.tsx";
import { TextField } from "../../components/text-field.tsx";

/** Fields need someone to remember what is in them. */
export function FieldSamples() {
  const [name, setName] = useState("guest-7f3a");
  const [wrong, setWrong] = useState("two words");
  const [size, setSize] = useState("small");
  return (
    <>
      <TextField
        label="Email address"
        ending="@example.com"
        value={name}
        onChange={setName}
      />
      <TextField
        label="Name"
        value={wrong}
        onChange={setWrong}
        error="Use one word."
      />
      <Choice
        label="Which size?"
        options={[
          { value: "small", label: "Small" },
          { value: "large", label: "Large" },
        ]}
        value={size}
        onChange={setSize}
      />
    </>
  );
}
