import { Input } from "../ui";
import "./AddressFields.css";
import type { Address } from "../../api/types";

export type AddressErrors = Partial<Record<keyof Address, string>>;

export const EMPTY_ADDRESS: Address = {
  full_name: "",
  street: "",
  city: "",
  state: "",
  zip: "",
};

export function validateAddress(address: Address): AddressErrors {
  const errors: AddressErrors = {};
  for (const key of ["full_name", "street", "city", "state", "zip"] as const) {
    if (!address[key].trim()) {
      errors[key] = "Required field";
    }
  }
  return errors;
}

export function AddressFields(props: {
  value: Address;
  onChange: (value: Address) => void;
  errors?: AddressErrors;
}): JSX.Element {
  const { value, onChange, errors = {} } = props;

  return (
    <div className="address-fields">
      <Input
        label="Full name"
        value={value.full_name}
        onChange={(e) => onChange({ ...value, full_name: e.target.value })}
        error={errors.full_name}
      />
      <Input
        label="Address"
        value={value.street}
        onChange={(e) => onChange({ ...value, street: e.target.value })}
        error={errors.street}
      />
      <Input
        label="City"
        value={value.city}
        onChange={(e) => onChange({ ...value, city: e.target.value })}
        error={errors.city}
      />
      <Input
        label="State"
        value={value.state}
        onChange={(e) => onChange({ ...value, state: e.target.value })}
        error={errors.state}
      />
      <Input
        label="ZIP code"
        value={value.zip}
        onChange={(e) => onChange({ ...value, zip: e.target.value })}
        error={errors.zip}
      />
    </div>
  );
}
