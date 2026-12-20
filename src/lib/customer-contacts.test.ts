/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { customerContacts } from "./customer-contacts";

describe("additional customer contacts", () => {
  it("shows every entered contact, without duplicating the legacy first phone", () => {
    const contacts = [
      { phone: "+79000000001", owner: "Мама" },
      { phone: "+79000000002", owner: "Брат" },
      { phone: "+79000000003", owner: "Друг" },
    ];
    expect(customerContacts({ extra_phones: contacts, additional_phone: contacts[0]!.phone })).toEqual(contacts);
  });
  it("keeps contacts for older customers without an array", () => {
    expect(customerContacts({ additional_phone: "+79000000001", additional_phone_owner: "Мама" }))
      .toEqual([{ phone: "+79000000001", owner: "Мама" }]);
  });
  it("does not display unused empty rows", () => {
    expect(customerContacts({ extra_phones: [{ phone: "", owner: "" }, null] })).toEqual([]);
  });
});