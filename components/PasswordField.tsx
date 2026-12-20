'use client'

import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordField({
  label = 'Password',
  newPassword = false,
  minLength,
}: {
  label?: string
  newPassword?: boolean
  minLength?: number
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const action = visible ? 'Hide password' : 'Show password'
  const Icon = visible ? EyeOff : Eye

  return (
    <div>
      <label className="required-mark" htmlFor={id}>
        {label}
      </label>
      <div className="password-field">
        <input
          id={id}
          name="password"
          type={visible ? 'text' : 'password'}
          autoComplete={newPassword ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          minLength={minLength}
        />
        <button
          type="button"
          aria-label={action}
          title={action}
          aria-controls={id}
          onClick={() => setVisible((value) => !value)}
        >
          <Icon aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
