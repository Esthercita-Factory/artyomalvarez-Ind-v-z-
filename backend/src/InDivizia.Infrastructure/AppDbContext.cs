using InDivizia.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace InDivizia.Infrastructure;

public class AppDbContext : DbContext
{
    private static readonly ValueConverter<DateTime, DateTime> UtcDateTimeConverter =
        new(
            toDb => toDb.Kind == DateTimeKind.Utc ? toDb : DateTime.SpecifyKind(toDb, DateTimeKind.Utc),
            fromDb => DateTime.SpecifyKind(fromDb, DateTimeKind.Utc));

    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Event> Events => Set<Event>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<PersonAlias> Aliases => Set<PersonAlias>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Event>(b =>
        {
            b.ToTable("events");
            b.HasKey(e => e.Id);
            b.Property(e => e.Id).ValueGeneratedNever();
            b.Property(e => e.OwnerUserId).HasMaxLength(64);
            b.Property(e => e.Name).IsRequired().HasMaxLength(60);
            b.Property(e => e.Type).IsRequired().HasMaxLength(20);
            b.Property(e => e.Mode).IsRequired().HasMaxLength(16).HasDefaultValue("massive");
            b.Property(e => e.CreatedAt).HasConversion(UtcDateTimeConverter);
            b.Property(e => e.UpdatedAt).HasConversion(UtcDateTimeConverter);
            b.Property(e => e.EditToken).IsRequired().HasMaxLength(128);
            b.Property(e => e.ReadToken).IsRequired().HasMaxLength(128);
            b.Property(e => e.GuestCounter).HasDefaultValue(0);
            b.HasIndex(e => e.OwnerUserId);
            b.HasIndex(e => e.EditToken);
            b.HasIndex(e => e.ReadToken);
            b.HasMany(e => e.Expenses)
                .WithOne()
                .HasForeignKey(x => x.EventId)
                .OnDelete(DeleteBehavior.Cascade);
            b.HasMany(e => e.Aliases)
                .WithOne()
                .HasForeignKey(x => x.EventId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Expense>(b =>
        {
            b.ToTable("expenses");
            b.HasKey(e => e.Id);
            b.Property(e => e.Id).ValueGeneratedNever();
            b.Property(e => e.PaidBy).IsRequired().HasMaxLength(60);
            b.Property(e => e.Description).HasMaxLength(200);
            b.Property(e => e.Amount).HasColumnType("decimal(18,2)");
            b.Property(e => e.Category).HasConversion<int>();
            b.Property(e => e.ReceiptPath).HasMaxLength(300);
            b.Property(e => e.CreatedAt).HasConversion(UtcDateTimeConverter);
        });

        modelBuilder.Entity<PersonAlias>(b =>
        {
            b.ToTable("person_aliases");
            b.HasKey(x => new { x.EventId, x.PersonKey });
            b.Property(x => x.PersonKey).IsRequired().HasMaxLength(60);
            b.Property(x => x.Alias).IsRequired().HasMaxLength(200);
        });
    }
}
