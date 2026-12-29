import BrandMark from './BrandMark'

// Logo de la agencia junto al del cliente, para el encabezado oscuro de la pantalla de inicio del proyecto.
export default function ProjectLogos({ clientName, clientLogo }: { clientName?: string; clientLogo?: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-7 gap-y-3 mt-6 mb-4">
      <BrandMark full variant="negative" className="h-10 sm:h-14 w-auto" />
      {clientLogo && (
        <>
          <span aria-hidden="true" className="h-8 sm:h-10 w-px bg-white/25" />
          <img src={clientLogo} alt={clientName ?? ''} className="h-10 sm:h-14 max-w-[130px] sm:max-w-[220px] object-contain" />
        </>
      )}
    </div>
  )
}
