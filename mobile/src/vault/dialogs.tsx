import { useState } from "react";
import { View } from "react-native";
import { cleanName, MAX_NAME_LENGTH, type PlaceColor } from "@/lib/vault/model";
import { Button } from "~/ui/button";
import { Field, FormMessage } from "~/ui/form";
import { Dialog, present, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { PlaceColorPicker } from "~/vault/colors";

export type NameRequest = {
  title: string;
  placeholder: string;
  action: string;
  name?: string;
  color?: PlaceColor;
  onSave: (name: string, color: PlaceColor) => void;
  /** Adds a Delete button. Only for what can be undone. */
  onDelete?: () => void;
};
export type ConfirmRequest = { title: string; text: string; action: string; onConfirm: () => void };
export type ColorRequest = { name: string; color: PlaceColor; onSave: (color: PlaceColor) => void };

export const Buttons = ({ children }: { children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 }}>{children}</View>
);

/** Asks for the name and color of a folder or category. */
export const askName = (request: NameRequest) => present(<NameDialog {...request} />);
function NameDialog({ title, placeholder, action, name: old, color: oldColor, onSave, onDelete }: NameRequest) {
  const { close } = useLayer();
  const [name, setName] = useState(old ?? "");
  const [color, setColor] = useState<PlaceColor>(oldColor ?? "none");
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const clean = cleanName(name);
    if (!clean) return setError("Enter a name.");
    close();
    onSave(clean, color);
  };
  return (
    <Dialog title={title}>
      <Field
        focus
        label="Name"
        value={name}
        placeholder={placeholder}
        maxLength={MAX_NAME_LENGTH}
        returnKeyType="done"
        onSubmitEditing={save}
        onChangeText={(text) => {
          setName(text);
          setError(null);
        }}
      />
      <FormMessage error={error} />
      <View style={{ gap: 4 }}>
        <Text weight="medium">Color</Text>
        <PlaceColorPicker value={color} onChange={setColor} />
      </View>
      <Buttons>
        {onDelete && (
          <Button
            look="destructive"
            style={{ marginRight: "auto" }}
            onPress={() => {
              close();
              onDelete();
            }}
          >
            Delete
          </Button>
        )}
        <Button look="outline" onPress={close}>
          Cancel
        </Button>
        <Button onPress={save}>{action}</Button>
      </Buttons>
    </Dialog>
  );
}

/** Any color for a folder or category. */
export const askColor = (request: ColorRequest) => present(<ColorDialog {...request} />);
function ColorDialog({ name, color: old, onSave }: ColorRequest) {
  const { close } = useLayer();
  const [color, setColor] = useState(old);
  return (
    <Dialog title={`Color of ${name}`}>
      <PlaceColorPicker startOpen value={color} onChange={setColor} />
      <Buttons>
        <Button look="outline" onPress={close}>
          Cancel
        </Button>
        <Button
          onPress={() => {
            close();
            onSave(color);
          }}
        >
          Save
        </Button>
      </Buttons>
    </Dialog>
  );
}

/** Asks before something that can't be undone. */
export const askConfirm = (request: ConfirmRequest) => present(<ConfirmDialog {...request} />);
function ConfirmDialog({ title, text, action, onConfirm }: ConfirmRequest) {
  const { close } = useLayer();
  return (
    <Dialog title={title} text={text}>
      <Buttons>
        <Button look="outline" onPress={close}>
          Cancel
        </Button>
        <Button
          look="destructive"
          onPress={() => {
            close();
            onConfirm();
          }}
        >
          {action}
        </Button>
      </Buttons>
    </Dialog>
  );
}
