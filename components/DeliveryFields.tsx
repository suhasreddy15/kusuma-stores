import { useId, useState, type ChangeEvent, type ReactNode } from 'react'
import { MapPin, UserRound } from 'lucide-react'
import type { Address } from '@/lib/model'

export const emptyAddress: Address = {
  name: '',
  phone: '',
  street: '',
  city: '',
  state: '',
  pin: '',
}

export function mobileNumber(input: string) {
  const digits = input.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

export default function DeliveryFields({
  value,
  onChange,
  email,
  onEmail,
  children,
}: {
  value: Address
  onChange: (value: Address) => void
  email?: string
  onEmail?: (value: string) => void
  children?: ReactNode
}) {
  const id = useId()
  const [touched, setTouched] = useState({ phone: false, pin: false })
  const badPhone = touched.phone && !/^[6-9]\d{9}$/.test(value.phone)
  const badPin = touched.pin && !/^[1-9]\d{5}$/.test(value.pin)
  function field(name: keyof Address, autoComplete: string, maxLength = 100) {
    return {
      name,
      required: true,
      maxLength,
      autoComplete,
      value: value[name],
      onChange(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
        const input = e.target.value
        const text =
          name === 'phone'
            ? mobileNumber(input)
            : name === 'pin'
              ? input.replace(/\D/g, '')
              : input
        onChange({ ...value, [name]: text })
      },
    }
  }
  return (
    <div className="delivery-fields">
      {children}
      <fieldset>
        <legend>
          <UserRound aria-hidden="true" />
          Contact details
        </legend>
        <div className="contact-grid">
          <label>
            Full Name
            <input {...field('name', 'name')} pattern=".*\S.*" />
          </label>
          <label>
            Mobile (+91)
            <input
              {...field('phone', 'tel-national', 18)}
              type="tel"
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              placeholder="10-digit number"
              aria-invalid={badPhone}
              aria-describedby={badPhone ? id + '-mobile' : undefined}
              onBlur={() => setTouched({ ...touched, phone: true })}
            />
            {badPhone && (
              <small id={id + '-mobile'}>
                Enter a valid 10-digit mobile number.
              </small>
            )}
          </label>
          {onEmail && (
            <label className="wide-field">
              Email address
              <input
                required
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => onEmail(e.target.value)}
              />
            </label>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          <MapPin aria-hidden="true" />
          Delivery within India
        </legend>
        <div className="location-grid">
          <label className="wide-field">
            Street address
            <textarea
              {...field('street', 'street-address', 350)}
              onInput={(e) => {
                const street = e.currentTarget
                street.setCustomValidity(
                  street.value.trim() ? '' : 'Enter your street address.',
                )
              }}
              rows={2}
              placeholder="House or flat number, street and locality"
            />
          </label>
          <label>
            City or town
            <input {...field('city', 'address-level2')} pattern=".*\S.*" />
          </label>
          <label>
            PIN code
            <input
              {...field('pin', 'postal-code', 6)}
              inputMode="numeric"
              pattern="[1-9][0-9]{5}"
              placeholder="6 digits"
              aria-invalid={badPin}
              aria-describedby={badPin ? id + '-pin' : undefined}
              onBlur={() => setTouched({ ...touched, pin: true })}
            />
            {badPin && (
              <small id={id + '-pin'}>Enter a valid 6-digit PIN.</small>
            )}
          </label>
          <label className="wide-field">
            State or union territory
            <input {...field('state', 'address-level1')} pattern=".*\S.*" />
          </label>
        </div>
      </fieldset>
    </div>
  )
}
