"use client";
import { useState } from "react";
import { Choice } from "../../components/choice.tsx";
import { Checkbox, CheckboxGroup } from "../../components/checkbox.tsx";
import { FieldWithButton } from "../../components/field-with-button.tsx";
import { Button } from "../../components/button.tsx";
import { Form } from "../../components/form.tsx";
import { Select } from "../../components/select.tsx";
import { TextField } from "../../components/text-field.tsx";

/** Fields need someone to remember what is in them. */
export function FieldSamples() {
  const [name, setName] = useState("guest-7f3a");
  const [wrong, setWrong] = useState("two words");
  const [size, setSize] = useState("small");
  const [passphrase, setPassphrase] = useState("not-a-real-one");
  const [isOn, setIsOn] = useState(true);
  return (
    <Form label="Fields" onSubmit={() => {}}>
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
      <TextField label="Link" value="https://example.com/" isReadOnly />
      <Choice
        label="Which size?"
        options={[
          { value: "small", label: "Small" },
          { value: "large", label: "Large" },
        ]}
        value={size}
        onChange={setSize}
      />
      <TextField
        label="Password"
        type="password"
        hint="At least 15 characters."
        value={passphrase}
        onChange={setPassphrase}
      />
      <FieldWithButton button={<Button variant="secondary">Use code</Button>}>
        <TextField label="Discount code" value={name} onChange={setName} />
      </FieldWithButton>
      <Select
        label="Which size, from a list?"
        options={[
          { value: "small", label: "Small" },
          { value: "large", label: "Large" },
        ]}
        value={size}
        onChange={setSize}
      />
      <CheckboxGroup label="Which tickets?">
        <Checkbox label="Row B, seat 12" isChecked={isOn} onChange={setIsOn} />
      </CheckboxGroup>
    </Form>
  );
}
