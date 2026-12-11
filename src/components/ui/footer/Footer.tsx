import { titleFont } from "@/config/fonts"
import Link from "next/link"
import { FaInstagram, FaTiktok, FaXTwitter } from "react-icons/fa6"

interface Props {
  company?: {
    name: string
    logo: string | null
    phone?: string | null
    instagramUrl?: string | null
    tiktokUrl?: string | null
    xUrl?: string | null
  }
}

export const Footer = ({ company }: Props) => {
  const year = new Date().getFullYear()
  const brand = company?.name || "APP | shop"

  const socialLinks = [
    { href: company?.instagramUrl, label: "Instagram", Icon: FaInstagram },
    { href: company?.tiktokUrl, label: "TikTok", Icon: FaTiktok },
    { href: company?.xUrl, label: "X", Icon: FaXTwitter },
  ].filter((item) => !!item.href)

  return (
    <footer className="w-full border-t border-gray-200 mt-10 mb-10 pt-6 text-xs">
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full justify-center items-center flex-wrap gap-y-2">
          <Link href={"/"} className="mx-3">
            <span className={`${titleFont.className} antialiased font-bold`}>{brand}</span>
            <span> © {year}</span>
          </Link>

          <Link href={"/"} className="mx-3">
            Privacidad & Legales
          </Link>
          <Link href={"/"} className="mx-3">
            Ubicaciones
          </Link>
        </div>

        {socialLinks.length > 0 && (
          <div className="flex flex-col items-center gap-2">
            <span className="text-gray-500">Seguinos</span>
            <div className="flex items-center gap-4">
              {socialLinks.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href!}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  title={label}
                  className="text-gray-600 hover:text-black transition-colors"
                >
                  <Icon size={20} />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </footer>
  )
}
